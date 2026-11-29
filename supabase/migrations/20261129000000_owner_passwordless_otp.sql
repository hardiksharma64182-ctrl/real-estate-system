-- ==============================================================================
-- LUXE ESTATE: Secure Passwordless Email OTP Authentication for Property Owners
-- 1. Removes any anonymous owner-email enumeration function
-- 2. Adds private transaction-bound grant table public.owner_otp_link_grants
-- 3. Replaces protect_profile_owner_link() to require Admin OR one-time
--    transaction-bound Owner OTP grant consumption (DELETE ... RETURNING)
-- 4. Adds sync_verified_owner_profile() (authenticated + email-confirmed only,
--    advisory-locked per user, strict role allowlist)
-- 5. Creates handle_new_user() & on_auth_user_created for Buyers only (never
--    promotes Buyers to Owner on signup)
-- 6. Adds partial unique index on public.profiles(owner_id)
-- 7. Splits persistent atomic rate limiting into:
--    - check_and_record_owner_otp_ip_rate_limit(p_ip_hash) (runs before lookup)
--    - check_and_record_owner_otp_email_cooldown(p_email_hash) (runs only for unique Owner)
-- 8. Enforces postgres ownership, pinned search_path, RLS, and explicit ACLs
-- Safe to re-run; preserves all existing RLS policies, roles, and records.
-- ==============================================================================

BEGIN;

-- 1. Remove unrestricted anonymous owner-email lookup & legacy combined rate-limit RPC
DROP FUNCTION IF EXISTS public.is_registered_owner_email(TEXT);
DROP FUNCTION IF EXISTS public.check_and_record_owner_otp_rate_limit(TEXT, TEXT);

-- 2. Enforce 1-to-1 Owner-to-Profile uniqueness for non-null owner_id links
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_unique_owner_id
  ON public.profiles(owner_id)
  WHERE owner_id IS NOT NULL;

-- 3. Private transaction-bound one-time grant table for verified Owner OTP linking
CREATE TABLE IF NOT EXISTS public.owner_otp_link_grants (
  user_id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  txid BIGINT NOT NULL DEFAULT txid_current(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.owner_otp_link_grants OWNER TO postgres;
ALTER TABLE public.owner_otp_link_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.owner_otp_link_grants FROM PUBLIC, anon, authenticated;

-- 4. Protect profiles.owner_id changes: allow Admin OR atomic one-time Owner OTP grant
CREATE OR REPLACE FUNCTION public.protect_profile_owner_link()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_consumed_grant INTEGER := 0;
BEGIN
  IF public.is_admin_or_trusted() THEN
    RETURN NEW;
  END IF;

  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF OLD.owner_id IS NULL
       AND NEW.owner_id IS NOT NULL
       AND NEW.role = 'owner' THEN
      DELETE FROM public.owner_otp_link_grants
      WHERE user_id = NEW.id
        AND owner_id = NEW.owner_id
        AND txid = txid_current()
      RETURNING 1 INTO v_consumed_grant;

      IF v_consumed_grant = 1 THEN
        RETURN NEW;
      END IF;
    END IF;

    RAISE EXCEPTION 'Only Admin can change an owner account link';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.protect_profile_owner_link() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.protect_profile_owner_link() FROM PUBLIC, anon, authenticated;

-- 5. Link the currently authenticated & email-verified user to their unique public.owners record
CREATE OR REPLACE FUNCTION public.sync_verified_owner_profile()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_email TEXT;
  v_confirmed_at TIMESTAMPTZ;
  v_owner_count INTEGER := 0;
  v_owner_id public.owners.id%TYPE;
  v_owner_name public.owners.name%TYPE;
  v_owner_phone public.owners.phone%TYPE;
  v_owner_address public.owners.address%TYPE;
  v_existing_role public.profiles.role%TYPE;
  v_existing_owner_id public.profiles.owner_id%TYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT email, email_confirmed_at
  INTO v_email, v_confirmed_at
  FROM auth.users
  WHERE id = v_user_id;

  IF v_email IS NULL OR v_confirmed_at IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Serialize concurrent Owner-linking attempts for the same authenticated user
  PERFORM pg_advisory_xact_lock(hashtext('owner_link:' || v_user_id::text));

  -- Never merge or overwrite a different user's profile sharing the same email
  IF EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(trim(email)) = lower(trim(v_email))
      AND id <> v_user_id
  ) THEN
    RAISE EXCEPTION 'Email conflict: another user profile already uses this email address.';
  END IF;

  SELECT COUNT(*)
  INTO v_owner_count
  FROM public.owners
  WHERE email IS NOT NULL
    AND lower(trim(email)) = lower(trim(v_email));

  IF v_owner_count = 0 THEN
    RETURN FALSE;
  END IF;

  IF v_owner_count > 1 THEN
    RAISE EXCEPTION 'Multiple owner records share this email. Please contact the administrator.';
  END IF;

  SELECT id, name, phone, address
  INTO v_owner_id, v_owner_name, v_owner_phone, v_owner_address
  FROM public.owners
  WHERE email IS NOT NULL
    AND lower(trim(email)) = lower(trim(v_email))
  LIMIT 1;

  SELECT role, owner_id
  INTO v_existing_role, v_existing_owner_id
  FROM public.profiles
  WHERE id = v_user_id;

  -- Allow only new/NULL, Buyer ('customer'), or Owner ('owner') profiles; reject Admin, Agent, etc.
  IF v_existing_role IS NOT NULL AND v_existing_role NOT IN ('customer', 'owner') THEN
    RETURN FALSE;
  END IF;

  -- Fail closed if the profile is already linked to a different Owner
  IF v_existing_owner_id IS NOT NULL AND v_existing_owner_id IS DISTINCT FROM v_owner_id THEN
    RETURN FALSE;
  END IF;

  -- Issue single-transaction grant before profile upsert
  INSERT INTO public.owner_otp_link_grants (user_id, owner_id, txid, created_at)
  VALUES (v_user_id, v_owner_id, txid_current(), NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    owner_id = EXCLUDED.owner_id,
    txid = EXCLUDED.txid,
    created_at = EXCLUDED.created_at;

  INSERT INTO public.profiles (id, email, name, role, phone, address, owner_id)
  VALUES (
    v_user_id,
    lower(trim(v_email)),
    v_owner_name,
    'owner',
    COALESCE(v_owner_phone, ''),
    COALESCE(v_owner_address, ''),
    v_owner_id
  )
  ON CONFLICT (id) DO UPDATE SET
    role = 'owner',
    owner_id = COALESCE(public.profiles.owner_id, EXCLUDED.owner_id),
    name = COALESCE(NULLIF(public.profiles.name, ''), EXCLUDED.name),
    phone = COALESCE(NULLIF(public.profiles.phone, ''), EXCLUDED.phone),
    address = COALESCE(NULLIF(public.profiles.address, ''), EXCLUDED.address),
    updated_at = NOW();

  -- Clean up any unconsumed grant (e.g. if INSERT succeeded or owner_id was unchanged)
  DELETE FROM public.owner_otp_link_grants
  WHERE user_id = v_user_id;

  RETURN TRUE;
END;
$$;

ALTER FUNCTION public.sync_verified_owner_profile() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.sync_verified_owner_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_verified_owner_profile() TO authenticated;

-- 6. Auto-create Buyer profiles on auth.users signup (never promotes Buyers to Owner)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Guard against profiles.email UNIQUE conflict with a different user ID
  IF EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(trim(email)) = lower(trim(new.email))
      AND id <> new.id
  ) THEN
    RAISE EXCEPTION 'Profile email conflict for user %', new.id;
  END IF;

  -- Strict security: All auth.users signups initialize as 'customer' with owner_id = NULL.
  -- Owner linking happens exclusively in sync_verified_owner_profile() after OTP verification.
  INSERT INTO public.profiles (
    id,
    email,
    name,
    role,
    avatar,
    phone,
    address,
    budget_range,
    agent_id,
    owner_id
  )
  VALUES (
    new.id,
    lower(trim(new.email)),
    COALESCE(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    'customer',
    COALESCE(new.raw_user_meta_data->>'avatar', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=400&q=80'),
    COALESCE(new.raw_user_meta_data->>'phone', ''),
    COALESCE(new.raw_user_meta_data->>'address', ''),
    COALESCE(new.raw_user_meta_data->>'budget_range', '$1M - $3M'),
    NULL,
    NULL
  )
  ON CONFLICT (id) DO UPDATE SET
    name = COALESCE(NULLIF(public.profiles.name, ''), EXCLUDED.name),
    avatar = COALESCE(NULLIF(public.profiles.avatar, ''), EXCLUDED.avatar),
    phone = COALESCE(NULLIF(public.profiles.phone, ''), EXCLUDED.phone),
    updated_at = NOW();

  RETURN new;
END;
$$;

ALTER FUNCTION public.handle_new_user() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 7. Persistent atomic rate limiting for Owner OTP requests (stores HMAC-SHA-256 hex hashes only)
CREATE TABLE IF NOT EXISTS public.owner_otp_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_count INTEGER NOT NULL DEFAULT 1,
  last_request_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_owner_otp_rate_limits_last_request_at
  ON public.owner_otp_rate_limits(last_request_at);

ALTER TABLE public.owner_otp_rate_limits OWNER TO postgres;
ALTER TABLE public.owner_otp_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.owner_otp_rate_limits FROM PUBLIC, anon, authenticated;

-- 7a. Atomic IP-level rate limit (runs BEFORE Owner lookup; max 10 requests / 60s per IP hash)
CREATE OR REPLACE FUNCTION public.check_and_record_owner_otp_ip_rate_limit(
  p_ip_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_ip_key TEXT;
  v_ip_count INTEGER;
  v_ip_window TIMESTAMPTZ;
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid IP hash format.';
  END IF;

  v_ip_key := 'ip:' || p_ip_hash;

  PERFORM pg_advisory_xact_lock(hashtext(v_ip_key));

  -- Opportunistic cleanup of stale buckets (> 1 hour)
  DELETE FROM public.owner_otp_rate_limits
  WHERE last_request_at < v_now - INTERVAL '1 hour';

  SELECT request_count, window_start
  INTO v_ip_count, v_ip_window
  FROM public.owner_otp_rate_limits
  WHERE bucket_key = v_ip_key;

  IF v_ip_count IS NOT NULL
     AND v_now - v_ip_window < INTERVAL '60 seconds'
     AND v_ip_count >= 10 THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.owner_otp_rate_limits (bucket_key, window_start, request_count, last_request_at)
  VALUES (v_ip_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_start = CASE
      WHEN v_now - public.owner_otp_rate_limits.window_start >= INTERVAL '60 seconds'
      THEN v_now
      ELSE public.owner_otp_rate_limits.window_start
    END,
    request_count = CASE
      WHEN v_now - public.owner_otp_rate_limits.window_start >= INTERVAL '60 seconds'
      THEN 1
      ELSE public.owner_otp_rate_limits.request_count + 1
    END,
    last_request_at = v_now;

  RETURN TRUE;
END;
$$;

ALTER FUNCTION public.check_and_record_owner_otp_ip_rate_limit(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.check_and_record_owner_otp_ip_rate_limit(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_record_owner_otp_ip_rate_limit(TEXT) TO service_role;

-- 7b. Atomic email cooldown (runs ONLY after confirming a unique registered Owner; 60s cooldown)
CREATE OR REPLACE FUNCTION public.check_and_record_owner_otp_email_cooldown(
  p_email_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_email_key TEXT;
  v_email_last TIMESTAMPTZ;
BEGIN
  IF p_email_hash IS NULL OR p_email_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid email hash format.';
  END IF;

  v_email_key := 'email:' || p_email_hash;

  PERFORM pg_advisory_xact_lock(hashtext(v_email_key));

  SELECT last_request_at
  INTO v_email_last
  FROM public.owner_otp_rate_limits
  WHERE bucket_key = v_email_key;

  IF v_email_last IS NOT NULL AND v_now - v_email_last < INTERVAL '60 seconds' THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.owner_otp_rate_limits (bucket_key, window_start, request_count, last_request_at)
  VALUES (v_email_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_start = v_now,
    request_count = 1,
    last_request_at = v_now;

  RETURN TRUE;
END;
$$;

ALTER FUNCTION public.check_and_record_owner_otp_email_cooldown(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.check_and_record_owner_otp_email_cooldown(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_record_owner_otp_email_cooldown(TEXT) TO service_role;

-- 8. Server-only exact normalized Owner lookup (lower(trim(email)), zero wildcards)
CREATE OR REPLACE FUNCTION public.find_unique_owner_by_email(p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count INTEGER := 0;
  v_owner_id TEXT;
BEGIN
  IF p_email IS NULL OR trim(p_email) = '' THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*)
  INTO v_count
  FROM public.owners
  WHERE email IS NOT NULL
    AND lower(trim(email)) = lower(trim(p_email));

  IF v_count <> 1 THEN
    RETURN NULL;
  END IF;

  SELECT id
  INTO v_owner_id
  FROM public.owners
  WHERE email IS NOT NULL
    AND lower(trim(email)) = lower(trim(p_email))
  LIMIT 1;

  RETURN v_owner_id;
END;
$$;

ALTER FUNCTION public.find_unique_owner_by_email(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.find_unique_owner_by_email(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_unique_owner_by_email(TEXT) TO service_role;

COMMIT;
