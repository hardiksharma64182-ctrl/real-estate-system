-- ==============================================================================
-- LUXE ESTATE: Passwordless Email OTP Authentication for Admin, Owner & Buyer
-- Builds on 20261129000000_owner_passwordless_otp.sql without weakening any
-- existing RLS policy, profile protection, or owner-link guard.
-- ==============================================================================

BEGIN;

-- 1. Private portal- and session-bound one-time Email OTP challenge table
CREATE TABLE IF NOT EXISTS public.portal_otp_challenges (
  user_id UUID PRIMARY KEY,
  portal TEXT NOT NULL CHECK (portal IN ('admin', 'owner', 'customer')),
  owner_id TEXT REFERENCES public.owners(id) ON DELETE CASCADE,
  session_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_portal_challenge_owner CHECK (
    (portal = 'owner' AND owner_id IS NOT NULL)
    OR (portal IN ('admin', 'customer') AND owner_id IS NULL)
  )
);

ALTER TABLE public.portal_otp_challenges OWNER TO postgres;
ALTER TABLE public.portal_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.portal_otp_challenges FROM PUBLIC, anon, authenticated;

-- 2. Service-role RPC called ONLY after server-side verifyOtp(type='email') succeeds
CREATE OR REPLACE FUNCTION public.record_verified_portal_otp_challenge(
  p_user_id UUID,
  p_portal TEXT,
  p_session_id UUID,
  p_owner_id TEXT DEFAULT NULL,
  p_ttl_seconds INTEGER DEFAULT 120
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL
     OR p_session_id IS NULL
     OR p_portal IS NULL
     OR p_portal NOT IN ('admin', 'owner', 'customer') THEN
    RAISE EXCEPTION 'Invalid challenge parameters.';
  END IF;

  IF p_portal = 'owner' AND (p_owner_id IS NULL OR trim(p_owner_id) = '') THEN
    RAISE EXCEPTION 'Owner challenge requires owner_id.';
  END IF;

  IF p_portal <> 'owner' AND p_owner_id IS NOT NULL THEN
    RAISE EXCEPTION 'Non-owner challenge must not specify owner_id.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions
    WHERE id = p_session_id
      AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Invalid or mismatched auth session.';
  END IF;

  DELETE FROM public.portal_otp_challenges
  WHERE expires_at <= NOW();

  INSERT INTO public.portal_otp_challenges (user_id, portal, owner_id, session_id, expires_at, created_at)
  VALUES (
    p_user_id,
    p_portal,
    p_owner_id,
    p_session_id,
    NOW() + make_interval(secs => GREATEST(30, LEAST(COALESCE(p_ttl_seconds, 120), 300))),
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    portal = EXCLUDED.portal,
    owner_id = EXCLUDED.owner_id,
    session_id = EXCLUDED.session_id,
    expires_at = EXCLUDED.expires_at,
    created_at = EXCLUDED.created_at;
END;
$$;

ALTER FUNCTION public.record_verified_portal_otp_challenge(UUID, TEXT, UUID, TEXT, INTEGER) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.record_verified_portal_otp_challenge(UUID, TEXT, UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_portal_otp_challenge(UUID, TEXT, UUID, TEXT, INTEGER) TO service_role;

-- 3. Unified session-bound profile verification/activation for Admin, Owner, and Buyer
CREATE OR REPLACE FUNCTION public.sync_verified_portal_profile(
  p_portal TEXT,
  p_name TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_budget_range TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_jwt JSONB := auth.jwt();
  v_session_id_text TEXT;
  v_session_id UUID;
  v_has_fresh_otp BOOLEAN := FALSE;
  v_email TEXT;
  v_confirmed_at TIMESTAMPTZ;
  v_existing_role public.profiles.role%TYPE;
  v_existing_owner_id public.profiles.owner_id%TYPE;
  v_owner_count INTEGER := 0;
  v_owner_id public.owners.id%TYPE;
  v_owner_name public.owners.name%TYPE;
  v_owner_phone public.owners.phone%TYPE;
  v_owner_address public.owners.address%TYPE;
  v_consumed_challenge INTEGER := 0;
BEGIN
  IF p_portal IS NULL OR p_portal NOT IN ('admin', 'owner', 'customer') THEN
    RETURN FALSE;
  END IF;

  IF v_user_id IS NULL OR jsonb_typeof(v_jwt) <> 'object' THEN
    RETURN FALSE;
  END IF;

  v_session_id_text := NULLIF(trim(v_jwt->>'session_id'), '');
  IF v_session_id_text IS NULL
     OR v_session_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN FALSE;
  END IF;
  v_session_id := v_session_id_text::uuid;

  IF jsonb_typeof(v_jwt->'amr') = 'array' THEN
    SELECT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_jwt->'amr') AS elem
      WHERE jsonb_typeof(elem) = 'object'
        AND elem->>'method' = 'otp'
        AND (elem->>'timestamp') ~ '^[0-9]{1,12}$'
        AND (elem->>'timestamp')::bigint >= EXTRACT(EPOCH FROM (NOW() - INTERVAL '5 minutes'))::bigint
        AND (elem->>'timestamp')::bigint <= EXTRACT(EPOCH FROM (NOW() + INTERVAL '30 seconds'))::bigint
    )
    INTO v_has_fresh_otp;
  END IF;

  IF NOT v_has_fresh_otp THEN
    RETURN FALSE;
  END IF;

  SELECT email, email_confirmed_at
  INTO v_email, v_confirmed_at
  FROM auth.users
  WHERE id = v_user_id;

  IF v_email IS NULL OR v_confirmed_at IS NULL THEN
    RETURN FALSE;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('portal_link:' || v_user_id::text));

  IF EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(trim(email)) = lower(trim(v_email))
      AND id <> v_user_id
  ) THEN
    RAISE EXCEPTION 'Email conflict: another user profile already uses this email address.';
  END IF;

  SELECT role, owner_id
  INTO v_existing_role, v_existing_owner_id
  FROM public.profiles
  WHERE id = v_user_id;

  -- ================= ADMIN PORTAL =================
  IF p_portal = 'admin' THEN
    IF v_existing_role IS DISTINCT FROM 'admin' THEN
      RETURN FALSE;
    END IF;

    DELETE FROM public.portal_otp_challenges
    WHERE user_id = v_user_id
      AND portal = 'admin'
      AND owner_id IS NULL
      AND session_id = v_session_id
      AND expires_at > NOW()
    RETURNING 1 INTO v_consumed_challenge;

    RETURN v_consumed_challenge = 1;
  END IF;

  -- ================= BUYER (CUSTOMER) PORTAL =================
  IF p_portal = 'customer' THEN
    IF v_existing_role IS NOT NULL AND v_existing_role <> 'customer' THEN
      RETURN FALSE;
    END IF;

    -- Never allow an Admin-registered Owner email to register or sync as a Buyer
    IF EXISTS (
      SELECT 1
      FROM public.owners
      WHERE email IS NOT NULL
        AND lower(trim(email)) = lower(trim(v_email))
    ) THEN
      RETURN FALSE;
    END IF;

    DELETE FROM public.portal_otp_challenges
    WHERE user_id = v_user_id
      AND portal = 'customer'
      AND owner_id IS NULL
      AND session_id = v_session_id
      AND expires_at > NOW()
    RETURNING 1 INTO v_consumed_challenge;

    IF v_consumed_challenge IS DISTINCT FROM 1 THEN
      RETURN FALSE;
    END IF;

    INSERT INTO public.profiles (
      id, email, name, role, phone, address, budget_range, agent_id, owner_id
    )
    VALUES (
      v_user_id,
      lower(trim(v_email)),
      COALESCE(NULLIF(trim(p_name), ''), split_part(lower(trim(v_email)), '@', 1)),
      'customer',
      COALESCE(trim(p_phone), ''),
      COALESCE(trim(p_address), ''),
      COALESCE(NULLIF(trim(p_budget_range), ''), '$1M - $3M'),
      NULL,
      NULL
    )
    ON CONFLICT (id) DO UPDATE SET
      name = COALESCE(NULLIF(trim(p_name), ''), NULLIF(public.profiles.name, ''), EXCLUDED.name),
      phone = COALESCE(NULLIF(trim(p_phone), ''), public.profiles.phone),
      address = COALESCE(NULLIF(trim(p_address), ''), public.profiles.address),
      budget_range = COALESCE(NULLIF(trim(p_budget_range), ''), public.profiles.budget_range),
      updated_at = NOW();

    RETURN TRUE;
  END IF;

  -- ================= OWNER PORTAL =================
  SELECT COUNT(*)
  INTO v_owner_count
  FROM public.owners
  WHERE email IS NOT NULL
    AND lower(trim(email)) = lower(trim(v_email));

  IF v_owner_count <> 1 THEN
    RETURN FALSE;
  END IF;

  SELECT id, name, phone, address
  INTO v_owner_id, v_owner_name, v_owner_phone, v_owner_address
  FROM public.owners
  WHERE email IS NOT NULL
    AND lower(trim(email)) = lower(trim(v_email))
  LIMIT 1;

  IF v_existing_role IS NOT NULL AND v_existing_role NOT IN ('customer', 'owner') THEN
    RETURN FALSE;
  END IF;

  IF v_existing_owner_id IS NOT NULL AND v_existing_owner_id IS DISTINCT FROM v_owner_id THEN
    RETURN FALSE;
  END IF;

  DELETE FROM public.portal_otp_challenges
  WHERE user_id = v_user_id
    AND portal = 'owner'
    AND owner_id = v_owner_id
    AND session_id = v_session_id
    AND expires_at > NOW()
  RETURNING 1 INTO v_consumed_challenge;

  IF v_consumed_challenge IS DISTINCT FROM 1 THEN
    RETURN FALSE;
  END IF;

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

  DELETE FROM public.owner_otp_link_grants
  WHERE user_id = v_user_id;

  RETURN TRUE;
END;
$$;

ALTER FUNCTION public.sync_verified_portal_profile(TEXT, TEXT, TEXT, TEXT, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.sync_verified_portal_profile(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_verified_portal_profile(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- Keep legacy sync_verified_owner_profile() delegated to the hardened portal RPC
CREATE OR REPLACE FUNCTION public.sync_verified_owner_profile()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  RETURN public.sync_verified_portal_profile('owner');
END;
$$;

ALTER FUNCTION public.sync_verified_owner_profile() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.sync_verified_owner_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_verified_owner_profile() TO authenticated;

-- 4. Portal-aware HMAC rate-limit RPC (service_role only)
CREATE OR REPLACE FUNCTION public.check_and_record_portal_otp_rate_limit(
  p_bucket_key TEXT,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_window INTERVAL := make_interval(secs => GREATEST(1, p_window_seconds));
  v_count INTEGER;
  v_window_start TIMESTAMPTZ;
BEGIN
  IF p_max_requests IS NULL OR p_max_requests < 1 OR p_window_seconds IS NULL OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid rate-limit parameters.';
  END IF;

  IF p_bucket_key IS NULL OR p_bucket_key !~ '^(send|verify):(admin|owner|customer):(ip|email):[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid rate-limit bucket key.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_bucket_key));

  DELETE FROM public.owner_otp_rate_limits
  WHERE last_request_at < v_now - INTERVAL '1 hour';

  SELECT request_count, window_start
  INTO v_count, v_window_start
  FROM public.owner_otp_rate_limits
  WHERE bucket_key = p_bucket_key;

  IF v_count IS NOT NULL
     AND v_now - v_window_start < v_window
     AND v_count >= p_max_requests THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.owner_otp_rate_limits (bucket_key, window_start, request_count, last_request_at)
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_start = CASE
      WHEN v_now - public.owner_otp_rate_limits.window_start >= v_window
      THEN v_now
      ELSE public.owner_otp_rate_limits.window_start
    END,
    request_count = CASE
      WHEN v_now - public.owner_otp_rate_limits.window_start >= v_window
      THEN 1
      ELSE public.owner_otp_rate_limits.request_count + 1
    END,
    last_request_at = v_now;

  RETURN TRUE;
END;
$$;

ALTER FUNCTION public.check_and_record_portal_otp_rate_limit(TEXT, INTEGER, INTEGER) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.check_and_record_portal_otp_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_record_portal_otp_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- 5. Server-only Admin & Buyer eligibility lookup RPCs (service_role only)
CREATE OR REPLACE FUNCTION public.find_unique_admin_by_email(p_email TEXT)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
BEGIN
  IF p_email IS NULL OR trim(p_email) = '' THEN
    RETURN NULL;
  END IF;

  SELECT id
  INTO v_admin_id
  FROM public.profiles
  WHERE role = 'admin'
    AND email IS NOT NULL
    AND lower(trim(email)) = lower(trim(p_email))
  LIMIT 1;

  RETURN v_admin_id;
END;
$$;

ALTER FUNCTION public.find_unique_admin_by_email(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.find_unique_admin_by_email(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_unique_admin_by_email(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.check_buyer_otp_eligibility(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing_role TEXT;
BEGIN
  IF p_email IS NULL OR trim(p_email) = '' THEN
    RETURN FALSE;
  END IF;

  -- Never allow an Admin-registered Owner email to authenticate or register as a Buyer
  IF EXISTS (
    SELECT 1
    FROM public.owners
    WHERE email IS NOT NULL
      AND lower(trim(email)) = lower(trim(p_email))
  ) THEN
    RETURN FALSE;
  END IF;

  SELECT role
  INTO v_existing_role
  FROM public.profiles
  WHERE email IS NOT NULL
    AND lower(trim(email)) = lower(trim(p_email))
  LIMIT 1;

  RETURN v_existing_role IS NULL OR v_existing_role = 'customer';
END;
$$;

ALTER FUNCTION public.check_buyer_otp_eligibility(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.check_buyer_otp_eligibility(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_buyer_otp_eligibility(TEXT) TO service_role;

COMMIT;
