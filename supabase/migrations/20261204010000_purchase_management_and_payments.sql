-- ==============================================================================
-- LUXE ESTATE - PHASE 2 (FINAL SECURITY-AUDITED EDITION)
-- Target Project: figgpqouvdigjcnkpiri
-- Status: PREPARED FOR USER REVIEW ONLY (NOT EXECUTED IN PRODUCTION)
--
-- Security & Integrity Guarantees:
--   1. Strict 3-Stage Separation:
--        - Event A (Captured) + Event B (Verified / Payment Verified)
--        - Request to Purchase requires explicit verified settlement evidence
--          (either verified Razorpay payment OR Admin-recorded verified offline
--          bank/escrow settlement) BEFORE finalize_property_sale() is permitted.
--        - Approved requests alone NEVER allow sale finalization.
--   2. Request Completion Lock:
--        - Direct updates setting purchase_requests.status = 'Completed' are
--          blocked by trigger; ONLY finalize_property_sale() may complete a request.
--   3. Sync Isolation:
--        - sync_purchase_from_request() NEVER sets purchase_status = 'Sale Finalized'.
--        - protect_purchases_lifecycle_integrity() enforces strict state transitions.
--   4. Single-Buyer Checkout Reservation & Expiry:
--        - At most ONE non-expired Pending reservation per property_id at any time
--          via uq_payments_single_active_pending_per_property + reserve_property_checkout().
--   5. Conflict Preservation & Controlled Refund:
--        - If a second payment succeeds after another buyer secured the property,
--          payments.status is recorded as 'Refund_Required' (conflict_detected = true),
--          the captured gateway_payment_id is preserved, notifications are sent,
--          and Edge Functions trigger a controlled refund workflow without ever
--          silently discarding the payment.
--   6. Post-Sale Refund Safety:
--        - Refunds NEVER alter public.properties.availability or revert a Sold
--          property back to Available.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 1. PURCHASE REQUESTS TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.purchase_requests (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  property_id TEXT NOT NULL REFERENCES public.properties(id) ON DELETE RESTRICT,
  owner_id TEXT REFERENCES public.owners(id) ON DELETE SET NULL,
  property_name TEXT NOT NULL,
  property_location TEXT,
  listed_price NUMERIC(14,2) NOT NULL CHECK (listed_price > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  offer_price NUMERIC(14,2) CHECK (offer_price IS NULL OR offer_price > 0),
  buyer_name TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  buyer_phone TEXT,
  financing_type TEXT NOT NULL DEFAULT 'Direct Bank Transfer'
    CHECK (financing_type IN ('Direct Bank Transfer', 'Home Loan / Mortgage', 'Escrow Settlement', 'Full Online Payment')),
  buyer_notes TEXT,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled', 'Completed')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewer_role TEXT CHECK (reviewer_role IS NULL OR reviewer_role IN ('admin', 'owner')),
  decision_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchase_requests_active_buyer_property
  ON public.purchase_requests (user_id, property_id)
  WHERE status IN ('Pending', 'Approved');

CREATE INDEX IF NOT EXISTS idx_purchase_requests_user_created
  ON public.purchase_requests (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchase_requests_owner_created
  ON public.purchase_requests (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchase_requests_status
  ON public.purchase_requests (status, created_at DESC);

-- ==============================================================================
-- 2. EXTEND EXISTING PUBLIC.PAYMENTS FOR RAZORPAY, RESERVATIONS & CONFLICTS
-- ==============================================================================
ALTER TABLE public.payments
  ALTER COLUMN currency SET DEFAULT 'INR',
  ALTER COLUMN payment_method SET DEFAULT 'Razorpay';

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS gateway TEXT NOT NULL DEFAULT 'razorpay',
  ADD COLUMN IF NOT EXISTS payment_environment TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS gateway_order_id TEXT,
  ADD COLUMN IF NOT EXISTS gateway_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS gateway_signature TEXT,
  ADD COLUMN IF NOT EXISTS gateway_webhook_event_id TEXT,
  ADD COLUMN IF NOT EXISTS purchase_request_id TEXT REFERENCES public.purchase_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS amount_paise BIGINT,
  ADD COLUMN IF NOT EXISTS reservation_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS conflict_detected BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS conflict_reason TEXT,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT,
  ADD COLUMN IF NOT EXISTS refund_id TEXT,
  ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS refund_reason TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_status_check,
  DROP CONSTRAINT IF EXISTS payments_environment_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_status_check
    CHECK (status IN (
      'Pending',
      'Authorized',
      'Captured',
      'Verified',
      'Completed',
      'Failed',
      'Expired',
      'Refund_Required',
      'Refund_Pending',
      'Refunded',
      'Demo_Completed'
    )),
  ADD CONSTRAINT payments_environment_check
    CHECK (payment_environment IN ('test', 'live'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_gateway_order_id
  ON public.payments (gateway_order_id)
  WHERE gateway_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_gateway_payment_id
  ON public.payments (gateway_payment_id)
  WHERE gateway_payment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_webhook_event_id
  ON public.payments (gateway_webhook_event_id)
  WHERE gateway_webhook_event_id IS NOT NULL;

-- Exclusive single Pending checkout reservation per property (reduces concurrent charge risk)
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_single_active_pending_per_property
  ON public.payments (property_id)
  WHERE status = 'Pending' AND property_id IS NOT NULL AND is_demo = false;

-- Single Verified / Captured / Authorized payment per property across ALL buyers
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_single_verified_per_property
  ON public.payments (property_id)
  WHERE status IN ('Authorized', 'Captured', 'Verified', 'Completed')
    AND property_id IS NOT NULL
    AND is_demo = false;

CREATE INDEX IF NOT EXISTS idx_payments_user_created
  ON public.payments (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_property_status
  ON public.payments (property_id, status);

-- ==============================================================================
-- 3. WEBHOOK EVENT IDEMPOTENCY TABLE (Dedicated Replay Log)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  gateway_order_id TEXT,
  gateway_payment_id TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 4. UNIFIED PURCHASES TABLE (With Mandatory Verified Settlement Evidence)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.purchases (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES public.properties(id) ON DELETE RESTRICT,
  owner_id TEXT REFERENCES public.owners(id) ON DELETE SET NULL,
  purchase_request_id TEXT REFERENCES public.purchase_requests(id) ON DELETE SET NULL,
  payment_id TEXT REFERENCES public.payments(id) ON DELETE SET NULL,
  purchase_method TEXT NOT NULL CHECK (purchase_method IN ('request_to_purchase', 'online_payment')),
  request_status TEXT CHECK (request_status IS NULL OR request_status IN ('Pending', 'Approved', 'Rejected', 'Cancelled', 'Completed')),
  payment_status TEXT CHECK (payment_status IS NULL OR payment_status IN (
    'Not Required',
    'Pending',
    'Authorized',
    'Captured',
    'Verified',
    'Completed',
    'Failed',
    'Expired',
    'Refund_Required',
    'Refund_Pending',
    'Refunded'
  )),
  purchase_status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (purchase_status IN (
      'Pending',
      'Approved',
      'Rejected',
      'Cancelled',
      'Payment Pending',
      'Payment Verified',
      'Conflict - Refund Required',
      'Sale Finalized',
      'Completed',
      'Failed',
      'Expired',
      'Refunded'
    )),
  property_name TEXT NOT NULL,
  property_location TEXT,
  property_image TEXT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  transaction_id TEXT,
  buyer_name TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  settlement_verified BOOLEAN NOT NULL DEFAULT false,
  settlement_type TEXT CHECK (settlement_type IS NULL OR settlement_type IN (
    'razorpay_online',
    'bank_transfer',
    'escrow',
    'mortgage_disbursement'
  )),
  settlement_reference TEXT,
  settlement_verified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  settlement_verified_at TIMESTAMPTZ,
  settlement_notes TEXT,
  finalized_at TIMESTAMPTZ,
  finalized_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  closing_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchases_request_id
  ON public.purchases (purchase_request_id)
  WHERE purchase_request_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchases_payment_id
  ON public.purchases (payment_id)
  WHERE payment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchases_single_verified_or_sold_per_property
  ON public.purchases (property_id)
  WHERE purchase_status IN ('Payment Verified', 'Sale Finalized', 'Completed');

CREATE INDEX IF NOT EXISTS idx_purchases_user_created
  ON public.purchases (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchases_owner_created
  ON public.purchases (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_purchases_status_created
  ON public.purchases (purchase_status, created_at DESC);

-- ==============================================================================
-- 5. NOTIFICATIONS TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info'
    CHECK (type IN ('info', 'success', 'warning', 'error', 'purchase', 'payment')),
  entity_type TEXT,
  entity_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
  ON public.notifications (user_id, is_read, created_at DESC);

-- ==============================================================================
-- 6. SECURITY & STATE-TRANSITION TRIGGERS
-- ==============================================================================

-- 6A. Enforce server-validated status transitions on public.purchase_requests
--     Blocks direct updates setting status = 'Completed' unless inside finalize_property_sale()
CREATE OR REPLACE FUNCTION public.protect_purchase_request_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  prop_rec RECORD;
  caller_owner_id TEXT;
  caller_jwt_email TEXT;
  is_privileged BOOLEAN;
BEGIN
  is_privileged := (auth.role() = 'service_role') OR public.is_admin_or_trusted();
  caller_jwt_email := lower(COALESCE(auth.jwt()->>'email', ''));

  IF TG_OP = 'INSERT' THEN
    SELECT id, name, location, price, owner_id, availability, image
    INTO prop_rec
    FROM public.properties
    WHERE id = NEW.property_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target property does not exist.';
    END IF;

    IF prop_rec.availability <> 'Available' THEN
      RAISE EXCEPTION 'Property "%" is currently % and cannot accept purchase requests.',
        prop_rec.name, prop_rec.availability;
    END IF;

    caller_owner_id := public.get_current_owner_id();
    IF caller_owner_id IS NOT NULL AND prop_rec.owner_id = caller_owner_id THEN
      RAISE EXCEPTION 'Owners cannot submit purchase requests for their own properties.';
    END IF;

    NEW.owner_id := prop_rec.owner_id;
    NEW.property_name := prop_rec.name;
    NEW.property_location := prop_rec.location;
    NEW.listed_price := prop_rec.price;
    NEW.currency := 'INR';
    NEW.offer_price := COALESCE(NEW.offer_price, prop_rec.price);
    NEW.updated_at := NOW();

    IF NOT is_privileged THEN
      IF auth.uid() IS NULL OR caller_jwt_email = '' THEN
        RAISE EXCEPTION 'Authenticated buyer session with verified email is required.';
      END IF;
      NEW.user_id := auth.uid();
      NEW.buyer_email := caller_jwt_email;
      NEW.status := 'Pending';
      NEW.reviewed_by := NULL;
      NEW.reviewer_role := NULL;
      NEW.decision_notes := NULL;
      NEW.reviewed_at := NULL;
    ELSIF NEW.status <> 'Pending' THEN
      RAISE EXCEPTION 'New purchase requests must start in Pending state.';
    END IF;

    RETURN NEW;
  END IF;

  NEW.updated_at := NOW();

  -- Block direct assignment to 'Completed' outside finalize_property_sale()
  IF NEW.status = 'Completed' AND OLD.status IS DISTINCT FROM 'Completed' THEN
    IF current_setting('luxe.allow_request_completion', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'Direct updates to purchase_requests.status = Completed are forbidden; finalize_property_sale() is required.';
    END IF;
    IF OLD.status <> 'Approved' THEN
      RAISE EXCEPTION 'Only Approved purchase requests may transition to Completed during sale finalization.';
    END IF;
  END IF;

  -- Terminal states cannot transition
  IF OLD.status IN ('Rejected', 'Cancelled', 'Completed') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Purchase request in terminal "%" state cannot change status.', OLD.status;
  END IF;

  IF is_privileged THEN
    IF auth.role() <> 'service_role' THEN
      IF NEW.id IS DISTINCT FROM OLD.id
         OR NEW.user_id IS DISTINCT FROM OLD.user_id
         OR NEW.property_id IS DISTINCT FROM OLD.property_id
         OR NEW.listed_price IS DISTINCT FROM OLD.listed_price
         OR NEW.currency IS DISTINCT FROM OLD.currency
         OR NEW.buyer_email IS DISTINCT FROM OLD.buyer_email
         OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Immutable purchase request keys cannot be altered.';
      END IF;
    END IF;

    IF OLD.status = 'Pending' AND NEW.status NOT IN ('Pending', 'Approved', 'Rejected', 'Cancelled') THEN
      RAISE EXCEPTION 'Invalid transition from Pending to %.', NEW.status;
    END IF;

    IF OLD.status = 'Approved' AND NEW.status NOT IN ('Approved', 'Completed', 'Cancelled') THEN
      RAISE EXCEPTION 'Approved requests can only transition to Cancelled (if unsettled) or Completed via finalization.';
    END IF;

    IF OLD.status = 'Approved' AND NEW.status = 'Cancelled' THEN
      IF EXISTS (
        SELECT 1 FROM public.purchases pur
        WHERE pur.purchase_request_id = OLD.id
          AND (pur.settlement_verified = true OR pur.payment_status IN ('Verified', 'Completed', 'Captured'))
      ) THEN
        RAISE EXCEPTION 'Cannot cancel an Approved request that already has verified payment or settlement.';
      END IF;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('Approved', 'Rejected') THEN
      NEW.reviewed_by := COALESCE(NEW.reviewed_by, auth.uid());
      NEW.reviewer_role := COALESCE(NEW.reviewer_role, 'admin');
      NEW.reviewed_at := COALESCE(NEW.reviewed_at, NOW());
    END IF;
    RETURN NEW;
  END IF;

  -- Authorized Property Owner reviewing a Pending request for their own listing
  caller_owner_id := public.get_current_owner_id();
  IF caller_owner_id IS NOT NULL AND OLD.owner_id = caller_owner_id THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.property_id IS DISTINCT FROM OLD.property_id
       OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
       OR NEW.property_name IS DISTINCT FROM OLD.property_name
       OR NEW.property_location IS DISTINCT FROM OLD.property_location
       OR NEW.listed_price IS DISTINCT FROM OLD.listed_price
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.offer_price IS DISTINCT FROM OLD.offer_price
       OR NEW.buyer_name IS DISTINCT FROM OLD.buyer_name
       OR NEW.buyer_email IS DISTINCT FROM OLD.buyer_email
       OR NEW.buyer_phone IS DISTINCT FROM OLD.buyer_phone
       OR NEW.financing_type IS DISTINCT FROM OLD.financing_type
       OR NEW.buyer_notes IS DISTINCT FROM OLD.buyer_notes
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Owners can only approve or reject Pending requests and add decision notes.';
    END IF;

    IF OLD.status <> 'Pending' OR NEW.status NOT IN ('Approved', 'Rejected') THEN
      RAISE EXCEPTION 'Only Pending purchase requests may be Approved or Rejected by Owner.';
    END IF;

    NEW.reviewed_by := auth.uid();
    NEW.reviewer_role := 'owner';
    NEW.reviewed_at := NOW();
    RETURN NEW;
  END IF;

  -- Buyer cancelling their own Pending request
  IF auth.uid() = OLD.user_id THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.property_id IS DISTINCT FROM OLD.property_id
       OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
       OR NEW.property_name IS DISTINCT FROM OLD.property_name
       OR NEW.property_location IS DISTINCT FROM OLD.property_location
       OR NEW.listed_price IS DISTINCT FROM OLD.listed_price
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.offer_price IS DISTINCT FROM OLD.offer_price
       OR NEW.buyer_name IS DISTINCT FROM OLD.buyer_name
       OR NEW.buyer_email IS DISTINCT FROM OLD.buyer_email
       OR NEW.buyer_phone IS DISTINCT FROM OLD.buyer_phone
       OR NEW.financing_type IS DISTINCT FROM OLD.financing_type
       OR NEW.buyer_notes IS DISTINCT FROM OLD.buyer_notes
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewer_role IS DISTINCT FROM OLD.reviewer_role
       OR NEW.decision_notes IS DISTINCT FROM OLD.decision_notes
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Buyers cannot modify protected purchase request fields.';
    END IF;

    IF OLD.status = 'Pending' AND NEW.status = 'Cancelled' THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Buyers can only cancel their own Pending purchase requests.';
  END IF;

  RAISE EXCEPTION 'Permission denied updating purchase request.';
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_purchase_request_integrity ON public.purchase_requests;
CREATE TRIGGER trg_protect_purchase_request_integrity
  BEFORE INSERT OR UPDATE ON public.purchase_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_purchase_request_integrity();

-- 6B. Enforce server-validated status transitions on public.payments
CREATE OR REPLACE FUNCTION public.protect_payment_status_transitions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_demo = false AND NEW.status <> 'Pending' THEN
      RAISE EXCEPTION 'New non-demo payments must initialize in Pending state.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Terminal states cannot mutate further
  IF OLD.status IN ('Failed', 'Expired', 'Refunded') THEN
    RAISE EXCEPTION 'Payment in terminal "%" state cannot transition to "%".', OLD.status, NEW.status;
  END IF;

  IF OLD.status = 'Pending'
     AND NEW.status NOT IN ('Authorized', 'Captured', 'Verified', 'Failed', 'Expired', 'Refund_Required') THEN
    RAISE EXCEPTION 'Invalid payment transition: % -> %.', OLD.status, NEW.status;
  END IF;

  IF OLD.status = 'Authorized'
     AND NEW.status NOT IN ('Captured', 'Verified', 'Failed', 'Refund_Required') THEN
    RAISE EXCEPTION 'Invalid payment transition: % -> %.', OLD.status, NEW.status;
  END IF;

  IF OLD.status = 'Captured'
     AND NEW.status NOT IN ('Verified', 'Refund_Required', 'Refund_Pending', 'Refunded') THEN
    RAISE EXCEPTION 'Invalid payment transition: % -> %.', OLD.status, NEW.status;
  END IF;

  IF OLD.status IN ('Verified', 'Completed')
     AND NEW.status NOT IN ('Refund_Pending', 'Refunded') THEN
    RAISE EXCEPTION 'Verified payment can only transition to Refund_Pending or Refunded (attempted %).', NEW.status;
  END IF;

  IF OLD.status = 'Refund_Required'
     AND NEW.status NOT IN ('Refund_Pending', 'Refunded') THEN
    RAISE EXCEPTION 'Conflict payment (Refund_Required) can only transition to Refund_Pending or Refunded.';
  END IF;

  IF OLD.status = 'Refund_Pending'
     AND NEW.status NOT IN ('Refunded') THEN
    RAISE EXCEPTION 'Refund_Pending can only transition to Refunded.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_payment_status_transitions ON public.payments;
CREATE TRIGGER trg_protect_payment_status_transitions
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_payment_status_transitions();

-- 6C. Enforce server-validated lifecycle transitions on public.purchases
--     Sale Finalized is STRICTLY forbidden outside finalize_property_sale().
CREATE OR REPLACE FUNCTION public.protect_purchases_lifecycle_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.purchase_status NOT IN ('Pending', 'Payment Pending') THEN
      RAISE EXCEPTION 'New purchases must initialize as Pending or Payment Pending (got %).', NEW.purchase_status;
    END IF;
    IF NEW.purchase_status = 'Sale Finalized' OR NEW.settlement_verified = true THEN
      RAISE EXCEPTION 'New purchases cannot be inserted as Sale Finalized or settlement_verified.';
    END IF;
    RETURN NEW;
  END IF;

  -- Sale Finalized can ONLY be entered via finalize_property_sale() transaction GUC
  IF NEW.purchase_status = 'Sale Finalized' AND OLD.purchase_status IS DISTINCT FROM 'Sale Finalized' THEN
    IF current_setting('luxe.allow_sale_finalization', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'purchase_status = Sale Finalized may only be set inside finalize_property_sale().';
    END IF;
    IF NEW.settlement_verified IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Cannot mark Sale Finalized without verified settlement evidence.';
    END IF;
  END IF;

  -- Preserve legal Sale Finalized state permanently (even if post-sale financial refund is logged)
  IF OLD.purchase_status = 'Sale Finalized' AND NEW.purchase_status IS DISTINCT FROM 'Sale Finalized' THEN
    RAISE EXCEPTION 'Legal Sale Finalized status is permanent and cannot revert to "%".', NEW.purchase_status;
  END IF;

  IF OLD.purchase_status IN ('Rejected', 'Cancelled', 'Refunded')
     AND NEW.purchase_status IS DISTINCT FROM OLD.purchase_status THEN
    RAISE EXCEPTION 'Purchase in terminal "%" state cannot transition to "%".', OLD.purchase_status, NEW.purchase_status;
  END IF;

  IF OLD.purchase_status = 'Pending'
     AND NEW.purchase_status NOT IN ('Pending', 'Approved', 'Rejected', 'Cancelled', 'Payment Pending') THEN
    RAISE EXCEPTION 'Invalid purchase transition: Pending -> %.', NEW.purchase_status;
  END IF;

  IF OLD.purchase_status = 'Approved'
     AND NEW.purchase_status NOT IN ('Approved', 'Rejected', 'Cancelled', 'Payment Pending', 'Payment Verified') THEN
    RAISE EXCEPTION 'Invalid purchase transition: Approved -> %.', NEW.purchase_status;
  END IF;

  IF OLD.purchase_status = 'Payment Pending'
     AND NEW.purchase_status NOT IN ('Payment Pending', 'Approved', 'Payment Verified', 'Conflict - Refund Required', 'Failed', 'Expired') THEN
    RAISE EXCEPTION 'Invalid purchase transition: Payment Pending -> %.', NEW.purchase_status;
  END IF;

  IF OLD.purchase_status IN ('Failed', 'Expired')
     AND NEW.purchase_status NOT IN ('Failed', 'Expired', 'Approved', 'Payment Pending', 'Payment Verified') THEN
    RAISE EXCEPTION 'Invalid purchase transition: % -> %.', OLD.purchase_status, NEW.purchase_status;
  END IF;

  IF OLD.purchase_status = 'Payment Verified'
     AND NEW.purchase_status NOT IN ('Payment Verified', 'Sale Finalized', 'Refunded') THEN
    RAISE EXCEPTION 'Invalid purchase transition: Payment Verified -> %.', NEW.purchase_status;
  END IF;

  IF OLD.purchase_status = 'Conflict - Refund Required'
     AND NEW.purchase_status NOT IN ('Conflict - Refund Required', 'Refunded') THEN
    RAISE EXCEPTION 'Conflict purchase can only transition to Refunded.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_purchases_lifecycle_integrity ON public.purchases;
CREATE TRIGGER trg_protect_purchases_lifecycle_integrity
  BEFORE INSERT OR UPDATE ON public.purchases
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_purchases_lifecycle_integrity();

-- 6D. Sync public.purchases & notifications from purchase_requests
--     INTENTIONALLY NEVER sets purchase_status = 'Sale Finalized' (handled strictly by finalize_property_sale)
CREATE OR REPLACE FUNCTION public.sync_purchase_from_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  prop_image TEXT;
  mapped_purchase_status TEXT;
  owner_profile_id UUID;
BEGIN
  SELECT image INTO prop_image
  FROM public.properties
  WHERE id = NEW.property_id;

  -- Notice: 'Completed' intentionally does NOT map to 'Sale Finalized' here.
  mapped_purchase_status := CASE NEW.status
    WHEN 'Pending' THEN 'Pending'
    WHEN 'Approved' THEN 'Approved'
    WHEN 'Rejected' THEN 'Rejected'
    WHEN 'Cancelled' THEN 'Cancelled'
    ELSE 'Pending'
  END;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.purchases (
      user_id,
      property_id,
      owner_id,
      purchase_request_id,
      purchase_method,
      request_status,
      payment_status,
      purchase_status,
      property_name,
      property_location,
      property_image,
      amount,
      currency,
      buyer_name,
      buyer_email
    )
    VALUES (
      NEW.user_id,
      NEW.property_id,
      NEW.owner_id,
      NEW.id,
      'request_to_purchase',
      NEW.status,
      'Not Required',
      mapped_purchase_status,
      NEW.property_name,
      NEW.property_location,
      prop_image,
      COALESCE(NEW.offer_price, NEW.listed_price),
      NEW.currency,
      NEW.buyer_name,
      NEW.buyer_email
    )
    ON CONFLICT (purchase_request_id) WHERE purchase_request_id IS NOT NULL
    DO UPDATE SET
      request_status = EXCLUDED.request_status,
      purchase_status = EXCLUDED.purchase_status,
      amount = EXCLUDED.amount,
      updated_at = NOW();

    INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
    VALUES (
      NEW.user_id,
      'Purchase Request Submitted',
      format('Your purchase request for "%s" has been submitted and is pending review.', NEW.property_name),
      'purchase',
      'purchase_request',
      NEW.id
    );

    IF NEW.owner_id IS NOT NULL THEN
      SELECT id INTO owner_profile_id
      FROM public.profiles
      WHERE owner_id = NEW.owner_id AND role = 'owner'
      LIMIT 1;

      IF owner_profile_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
        VALUES (
          owner_profile_id,
          'New Purchase Request Received',
          format('%s submitted a purchase request for "%s".', NEW.buyer_name, NEW.property_name),
          'purchase',
          'purchase_request',
          NEW.id
        );
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  -- Sync request_status only; never promote to Sale Finalized or overwrite settlement/payment states
  UPDATE public.purchases
  SET
    request_status = NEW.status,
    purchase_status = CASE
      WHEN purchase_status = 'Sale Finalized' THEN 'Sale Finalized'
      WHEN settlement_verified = true OR payment_status IN ('Verified', 'Completed') THEN purchase_status
      WHEN NEW.status IN ('Pending', 'Approved', 'Rejected', 'Cancelled') THEN mapped_purchase_status
      ELSE purchase_status
    END,
    updated_at = NOW()
  WHERE purchase_request_id = NEW.id;

  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('Approved', 'Rejected') THEN
    INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
    VALUES (
      NEW.user_id,
      CASE NEW.status
        WHEN 'Approved' THEN 'Purchase Request Approved'
        ELSE 'Purchase Request Declined'
      END,
      CASE NEW.status
        WHEN 'Approved' THEN format(
          'Your purchase request for "%s" was approved (%s). Verified online payment or administrator-verified settlement evidence is required before legal sale completion.%s',
          NEW.property_name,
          COALESCE(NEW.reviewer_role, 'review team'),
          CASE WHEN NEW.decision_notes IS NOT NULL AND NEW.decision_notes <> '' THEN ' Note: ' || NEW.decision_notes ELSE '' END
        )
        ELSE format(
          'Your purchase request for "%s" was declined.%s',
          NEW.property_name,
          CASE WHEN NEW.decision_notes IS NOT NULL AND NEW.decision_notes <> '' THEN ' Reason: ' || NEW.decision_notes ELSE '' END
        )
      END,
      CASE NEW.status WHEN 'Approved' THEN 'success' ELSE 'warning' END,
      'purchase_request',
      NEW.id
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_purchase_from_request ON public.purchase_requests;
CREATE TRIGGER trg_sync_purchase_from_request
  AFTER INSERT OR UPDATE ON public.purchase_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_purchase_from_request();

-- 6E. Protect notification content (allow users to mark only is_read)
CREATE OR REPLACE FUNCTION public.protect_notification_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (auth.role() = 'service_role') OR public.is_admin_or_trusted() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
     OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only notification read status (is_read) may be updated.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_notification_update ON public.notifications;
CREATE TRIGGER trg_protect_notification_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_notification_update();

-- ==============================================================================
-- 7. ATOMIC CONCURRENCY-SAFE RPCs (RESERVATION, VERIFY, SETTLEMENT, REFUND, SALE)
-- ==============================================================================

-- 7A. Exclusive Short-Lived Property Checkout Reservation (service_role only)
--     Expires stale >10min Pending reservations cleanly & blocks concurrent buyers BEFORE charging
CREATE OR REPLACE FUNCTION public.reserve_property_checkout(
  p_property_id TEXT,
  p_user_id UUID,
  p_buyer_name TEXT,
  p_buyer_email TEXT,
  p_buyer_phone TEXT DEFAULT NULL,
  p_purchase_request_id TEXT DEFAULT NULL,
  p_environment TEXT DEFAULT 'test',
  p_reservation_minutes INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prop public.properties%ROWTYPE;
  v_active_pending public.payments%ROWTYPE;
  v_pay_id TEXT;
  v_pur_id TEXT;
  v_amount_inr NUMERIC(14,2);
  v_amount_paise BIGINT;
  v_expires_at TIMESTAMPTZ;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only backend service_role may reserve property checkout.';
  END IF;

  -- Lock property row exclusively to serialize concurrent checkout attempts
  SELECT * INTO v_prop
  FROM public.properties
  WHERE id = p_property_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'Property listing was not found.');
  END IF;

  IF v_prop.availability <> 'Available' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 409,
      'error', format('Property is currently "%s" and cannot accept online payments.', v_prop.availability)
    );
  END IF;

  v_amount_inr := v_prop.price;
  IF v_amount_inr IS NULL OR v_amount_inr < 1 THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'error', 'Property price must be at least ₹1 for Razorpay checkout.');
  END IF;
  v_amount_paise := round(v_amount_inr * 100)::BIGINT;

  -- Check if any buyer already secured a Verified / Captured / Authorized payment or Finalized purchase
  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE property_id = p_property_id
      AND is_demo = false
      AND status IN ('Authorized', 'Captured', 'Verified', 'Completed', 'Refund_Required')
  ) OR EXISTS (
    SELECT 1 FROM public.purchases
    WHERE property_id = p_property_id
      AND purchase_status IN ('Payment Verified', 'Sale Finalized', 'Completed')
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 409,
      'error', 'This property already has an active verified payment or pending settlement conflict.'
    );
  END IF;

  -- Inspect existing Pending reservation for this property
  SELECT * INTO v_active_pending
  FROM public.payments
  WHERE property_id = p_property_id
    AND is_demo = false
    AND status = 'Pending'
  FOR UPDATE;

  IF FOUND THEN
    IF v_active_pending.reservation_expires_at IS NULL
       OR v_active_pending.reservation_expires_at <= v_now
       OR (v_active_pending.user_id = p_user_id AND v_active_pending.gateway_payment_id IS NULL AND (v_now - v_active_pending.created_at) > INTERVAL '5 seconds') THEN
      -- Expire timed-out reservation or stale retry from same buyer
      UPDATE public.payments
      SET status = 'Expired',
          failure_reason = CASE
            WHEN v_active_pending.user_id = p_user_id THEN 'Superseded by a new checkout attempt from same buyer.'
            ELSE '10-minute checkout reservation window expired without payment.'
          END,
          updated_at = v_now
      WHERE id = v_active_pending.id;

      UPDATE public.purchases
      SET payment_status = 'Expired',
          purchase_status = CASE WHEN request_status = 'Approved' THEN 'Approved' ELSE 'Expired' END,
          updated_at = v_now
      WHERE payment_id = v_active_pending.id
        AND purchase_status = 'Payment Pending';
    ELSE
      RETURN jsonb_build_object(
        'ok', false,
        'status', 409,
        'error', CASE
          WHEN v_active_pending.user_id = p_user_id THEN 'You already have an active Razorpay checkout session open for this property. Complete it or wait a few seconds before retrying.'
          ELSE format('Another buyer currently holds a temporary checkout reservation for this property until %s UTC. Please try again shortly if uncompleted.', to_char(v_active_pending.reservation_expires_at AT TIME ZONE 'UTC', 'HH24:MI:SS'))
        END
      );
    END IF;
  END IF;

  v_pay_id := 'pay-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  v_expires_at := v_now + make_interval(mins => GREATEST(2, LEAST(p_reservation_minutes, 15)));

  INSERT INTO public.payments (
    id,
    user_id,
    property_id,
    property_name,
    customer_name,
    customer_email,
    customer_phone,
    amount,
    amount_paise,
    currency,
    payment_method,
    gateway,
    payment_environment,
    reservation_expires_at,
    status,
    purpose,
    is_demo,
    purchase_request_id,
    created_at,
    updated_at
  )
  VALUES (
    v_pay_id,
    p_user_id,
    p_property_id,
    v_prop.name,
    p_buyer_name,
    p_buyer_email,
    p_buyer_phone,
    v_amount_inr,
    v_amount_paise,
    'INR',
    'Razorpay',
    'razorpay',
    p_environment,
    v_expires_at,
    'Pending',
    'Full Property Purchase',
    false,
    p_purchase_request_id,
    v_now,
    v_now
  );

  IF p_purchase_request_id IS NOT NULL THEN
    UPDATE public.purchases
    SET payment_id = v_pay_id,
        payment_status = 'Pending',
        purchase_status = 'Payment Pending',
        amount = v_amount_inr,
        currency = 'INR',
        updated_at = v_now
    WHERE purchase_request_id = p_purchase_request_id
    RETURNING id INTO v_pur_id;
  END IF;

  IF v_pur_id IS NULL THEN
    v_pur_id := 'pur-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    INSERT INTO public.purchases (
      id,
      user_id,
      property_id,
      owner_id,
      purchase_request_id,
      payment_id,
      purchase_method,
      request_status,
      payment_status,
      purchase_status,
      property_name,
      property_location,
      property_image,
      amount,
      currency,
      buyer_name,
      buyer_email,
      created_at,
      updated_at
    )
    VALUES (
      v_pur_id,
      p_user_id,
      p_property_id,
      v_prop.owner_id,
      p_purchase_request_id,
      v_pay_id,
      CASE WHEN p_purchase_request_id IS NOT NULL THEN 'request_to_purchase' ELSE 'online_payment' END,
      CASE WHEN p_purchase_request_id IS NOT NULL THEN 'Approved' ELSE NULL END,
      'Pending',
      'Payment Pending',
      v_prop.name,
      v_prop.location,
      v_prop.image,
      v_amount_inr,
      'INR',
      p_buyer_name,
      p_buyer_email,
      v_now,
      v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'paymentRecordId', v_pay_id,
    'purchaseId', v_pur_id,
    'propertyName', v_prop.name,
    'propertyLocation', v_prop.location,
    'amount', v_amount_inr,
    'amountPaise', v_amount_paise,
    'reservationExpiresAt', v_expires_at
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 409,
      'error', 'Concurrent reservation conflict: another buyer holds the active checkout lock for this property.'
    );
END;
$$;

-- 7B. Release a Pending reservation immediately if Razorpay Order creation fails
CREATE OR REPLACE FUNCTION public.release_payment_reservation(
  p_payment_record_id TEXT,
  p_reason TEXT DEFAULT 'Gateway order initialization failed.'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only backend service_role may release reservations.';
  END IF;

  UPDATE public.payments
  SET status = 'Failed',
      failure_reason = p_reason,
      updated_at = v_now
  WHERE id = p_payment_record_id
    AND status = 'Pending'
    AND gateway_order_id IS NULL;

  UPDATE public.purchases
  SET payment_status = 'Failed',
      purchase_status = CASE WHEN request_status = 'Approved' THEN 'Approved' ELSE 'Failed' END,
      updated_at = v_now
  WHERE payment_id = p_payment_record_id
    AND purchase_status = 'Payment Pending';
END;
$$;

-- 7C. Record Verified Online Payment OR Preserve Conflict & Trigger Controlled Refund
CREATE OR REPLACE FUNCTION public.finalize_verified_razorpay_payment(
  p_order_id TEXT,
  p_payment_id TEXT,
  p_signature TEXT,
  p_method_label TEXT,
  p_metadata JSONB,
  p_webhook_event_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pay public.payments%ROWTYPE;
  v_prop public.properties%ROWTYPE;
  v_owner_profile_id UUID;
  v_admin RECORD;
  v_now TIMESTAMPTZ := NOW();
  v_conflict_msg TEXT;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only backend service_role may verify Razorpay payments.';
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE gateway_order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false, 'error', 'Payment order not found.');
  END IF;

  -- Idempotent return for already processed states (never silently drop Refund_Required)
  IF v_pay.status IN ('Verified', 'Completed', 'Refunded', 'Refund_Pending', 'Refund_Required') THEN
    RETURN jsonb_build_object(
      'found', true,
      'alreadyProcessed', true,
      'verified', (v_pay.status IN ('Verified', 'Completed')),
      'conflict', (v_pay.status = 'Refund_Required' OR v_pay.conflict_detected),
      'requiresRefund', (v_pay.status = 'Refund_Required'),
      'status', v_pay.status,
      'transactionId', COALESCE(v_pay.gateway_payment_id, v_pay.transaction_id),
      'gatewayPaymentId', COALESCE(v_pay.gateway_payment_id, p_payment_id),
      'amount', v_pay.amount,
      'amountPaise', v_pay.amount_paise,
      'paymentId', v_pay.id
    );
  END IF;

  IF v_pay.property_id IS NOT NULL THEN
    SELECT * INTO v_prop
    FROM public.properties
    WHERE id = v_pay.property_id
    FOR UPDATE;
  END IF;

  -- Detect conflict if property was already Sold OR another buyer already verified payment
  IF v_prop.id IS NULL OR v_prop.availability NOT IN ('Available', 'Under Offer') THEN
    v_conflict_msg := format('Property "%s" was already sold or marked %s before this captured payment completed.',
      COALESCE(v_prop.name, v_pay.property_name), COALESCE(v_prop.availability, 'unavailable'));
  ELSIF EXISTS (
    SELECT 1 FROM public.payments
    WHERE property_id = v_pay.property_id
      AND id <> v_pay.id
      AND is_demo = false
      AND status IN ('Authorized', 'Captured', 'Verified', 'Completed')
  ) OR EXISTS (
    SELECT 1 FROM public.purchases
    WHERE property_id = v_pay.property_id
      AND payment_id IS DISTINCT FROM v_pay.id
      AND purchase_status IN ('Payment Verified', 'Sale Finalized', 'Completed')
  ) THEN
    v_conflict_msg := 'Another buyer already secured verified payment for this property first.';
  END IF;

  IF v_conflict_msg IS NOT NULL THEN
    -- Preserve full captured payment evidence and enter controlled Refund_Required state
    UPDATE public.payments
    SET status = 'Refund_Required',
        payment_method = COALESCE(NULLIF(p_method_label, ''), 'Razorpay'),
        transaction_id = p_payment_id,
        gateway_payment_id = p_payment_id,
        gateway_signature = COALESCE(p_signature, gateway_signature),
        gateway_webhook_event_id = COALESCE(p_webhook_event_id, gateway_webhook_event_id),
        captured_at = COALESCE(captured_at, v_now),
        conflict_detected = true,
        conflict_reason = v_conflict_msg,
        failure_reason = v_conflict_msg,
        metadata = COALESCE(v_pay.metadata, '{}'::jsonb) || COALESCE(p_metadata, '{}'::jsonb),
        updated_at = v_now
    WHERE id = v_pay.id;

    UPDATE public.purchases
    SET payment_status = 'Refund_Required',
        purchase_status = 'Conflict - Refund Required',
        transaction_id = p_payment_id,
        updated_at = v_now
    WHERE payment_id = v_pay.id;

    IF v_pay.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
      VALUES (
        v_pay.user_id,
        'Concurrent Purchase Conflict — Refund Initiated',
        format('Your Razorpay payment (%s) for "%s" arrived after another buyer secured the property. It has been recorded for controlled automatic refund.', p_payment_id, v_pay.property_name),
        'warning',
        'payment',
        v_pay.id
      );
    END IF;

    FOR v_admin IN SELECT id FROM public.profiles WHERE role = 'admin' LOOP
      INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
      VALUES (
        v_admin.id,
        'Action Required: Payment Conflict Recorded',
        format('Second captured payment (%s) for "%s" marked Refund_Required (%s). Audit refund status in Purchase Management.', p_payment_id, v_pay.property_name, v_conflict_msg),
        'warning',
        'payment',
        v_pay.id
      );
    END LOOP;

    RETURN jsonb_build_object(
      'found', true,
      'verified', false,
      'conflict', true,
      'requiresRefund', true,
      'status', 'Refund_Required',
      'paymentId', v_pay.id,
      'gatewayPaymentId', p_payment_id,
      'amountPaise', v_pay.amount_paise,
      'amount', v_pay.amount,
      'message', v_conflict_msg
    );
  END IF;

  -- Normal Non-Conflict Path: Transition payment -> Verified + settlement_verified = true
  BEGIN
    UPDATE public.payments
    SET status = 'Verified',
        payment_method = COALESCE(NULLIF(p_method_label, ''), 'Razorpay'),
        transaction_id = p_payment_id,
        gateway_payment_id = p_payment_id,
        gateway_signature = COALESCE(p_signature, gateway_signature),
        gateway_webhook_event_id = COALESCE(p_webhook_event_id, gateway_webhook_event_id),
        captured_at = COALESCE(captured_at, v_now),
        verified_at = v_now,
        conflict_detected = false,
        failure_reason = NULL,
        metadata = COALESCE(v_pay.metadata, '{}'::jsonb) || COALESCE(p_metadata, '{}'::jsonb),
        updated_at = v_now
    WHERE id = v_pay.id;

    UPDATE public.purchases
    SET payment_status = 'Verified',
        purchase_status = 'Payment Verified',
        transaction_id = p_payment_id,
        settlement_verified = true,
        settlement_type = 'razorpay_online',
        settlement_reference = p_payment_id,
        settlement_verified_at = v_now,
        settlement_notes = 'Cryptographically verified via Razorpay HMAC-SHA256 & API reconciliation.',
        updated_at = v_now
    WHERE payment_id = v_pay.id;
  EXCEPTION
    WHEN unique_violation THEN
      -- Fallback race catcher: never silently drop the captured payment!
      UPDATE public.payments
      SET status = 'Refund_Required',
          transaction_id = p_payment_id,
          gateway_payment_id = p_payment_id,
          gateway_signature = COALESCE(p_signature, gateway_signature),
          captured_at = COALESCE(captured_at, v_now),
          conflict_detected = true,
          conflict_reason = 'Race-condition unique constraint triggered: property secured concurrently.',
          failure_reason = 'Concurrent purchase conflict: another buyer verified payment first.',
          updated_at = v_now
      WHERE id = v_pay.id;

      UPDATE public.purchases
      SET payment_status = 'Refund_Required',
          purchase_status = 'Conflict - Refund Required',
          transaction_id = p_payment_id,
          updated_at = v_now
      WHERE payment_id = v_pay.id;

      RETURN jsonb_build_object(
        'found', true,
        'verified', false,
        'conflict', true,
        'requiresRefund', true,
        'status', 'Refund_Required',
        'paymentId', v_pay.id,
        'gatewayPaymentId', p_payment_id,
        'amountPaise', v_pay.amount_paise,
        'amount', v_pay.amount,
        'message', 'Concurrent buyer verified payment first; refund workflow triggered.'
      );
  END;

  IF v_pay.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
    VALUES (
      v_pay.user_id,
      'Online Payment Verified (Awaiting Sale Finalization)',
      format(
        'Your Razorpay payment of ₹%s for "%s" succeeded and was verified (Ref: %s). An administrator will complete final legal sale transfer.',
        to_char(v_pay.amount, 'FM999,999,999,990'),
        v_pay.property_name,
        p_payment_id
      ),
      'payment',
      'payment',
      v_pay.id
    );
  END IF;

  IF v_prop.owner_id IS NOT NULL THEN
    SELECT id INTO v_owner_profile_id
    FROM public.profiles
    WHERE owner_id = v_prop.owner_id AND role = 'owner'
    LIMIT 1;

    IF v_owner_profile_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
      VALUES (
        v_owner_profile_id,
        'Verified Buyer Payment Received',
        format('Verified online payment received from %s for "%s". Pending administrator sale finalization.', v_pay.customer_name, v_pay.property_name),
        'success',
        'purchase',
        v_pay.id
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'alreadyProcessed', false,
    'verified', true,
    'conflict', false,
    'requiresRefund', false,
    'status', 'Verified',
    'transactionId', p_payment_id,
    'paymentId', v_pay.id
  );
END;
$$;

-- 7D. Record Failed / Cancelled payment (only from Pending)
CREATE OR REPLACE FUNCTION public.mark_razorpay_payment_failed(
  p_order_id TEXT,
  p_payment_id TEXT DEFAULT NULL,
  p_failure_reason TEXT DEFAULT 'Payment failed or cancelled at checkout.',
  p_notify_buyer BOOLEAN DEFAULT false,
  p_webhook_event_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pay public.payments%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only backend service_role may record failed payments.';
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE gateway_order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false, 'status', 'Missing');
  END IF;

  IF v_pay.status IN ('Captured', 'Verified', 'Completed', 'Refund_Required', 'Refund_Pending', 'Refunded') THEN
    RETURN jsonb_build_object('found', true, 'alreadyProcessed', true, 'status', v_pay.status);
  END IF;

  UPDATE public.payments
  SET status = 'Failed',
      gateway_payment_id = COALESCE(NULLIF(p_payment_id, ''), gateway_payment_id),
      gateway_webhook_event_id = COALESCE(p_webhook_event_id, gateway_webhook_event_id),
      failure_reason = p_failure_reason,
      updated_at = v_now
  WHERE id = v_pay.id
    AND status IN ('Pending', 'Authorized');

  UPDATE public.purchases
  SET payment_status = 'Failed',
      purchase_status = CASE
        WHEN request_status = 'Approved' THEN 'Approved'
        ELSE 'Failed'
      END,
      updated_at = v_now
  WHERE payment_id = v_pay.id
    AND purchase_status NOT IN ('Payment Verified', 'Sale Finalized', 'Completed', 'Conflict - Refund Required');

  IF p_notify_buyer AND v_pay.user_id IS NOT NULL AND v_pay.status IN ('Pending', 'Authorized') THEN
    INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
    VALUES (
      v_pay.user_id,
      'Online Payment Failed',
      format('Payment attempt for "%s" failed: %s', v_pay.property_name, p_failure_reason),
      'error',
      'payment',
      v_pay.id
    );
  END IF;

  RETURN jsonb_build_object('found', true, 'status', 'Failed');
END;
$$;

-- 7E. Record Razorpay Refund (Intentionally NEVER modifies properties.availability or Sale Finalized status)
CREATE OR REPLACE FUNCTION public.record_razorpay_refund(
  p_payment_id TEXT,
  p_refund_id TEXT,
  p_refund_amount NUMERIC,
  p_refund_reason TEXT,
  p_refunded_by UUID,
  p_is_processed BOOLEAN,
  p_webhook_event_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pay public.payments%ROWTYPE;
  v_next_status TEXT;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only backend service_role may record refunds.';
  END IF;

  SELECT * INTO v_pay
  FROM public.payments
  WHERE id = p_payment_id OR gateway_payment_id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  v_next_status := CASE WHEN p_is_processed THEN 'Refunded' ELSE 'Refund_Pending' END;

  UPDATE public.payments
  SET status = v_next_status,
      refund_id = COALESCE(NULLIF(p_refund_id, ''), refund_id),
      refund_amount = COALESCE(p_refund_amount, v_pay.amount),
      refund_reason = COALESCE(NULLIF(p_refund_reason, ''), refund_reason),
      refunded_at = CASE WHEN p_is_processed THEN COALESCE(refunded_at, v_now) ELSE refunded_at END,
      refunded_by = COALESCE(p_refunded_by, refunded_by),
      gateway_webhook_event_id = COALESCE(p_webhook_event_id, gateway_webhook_event_id),
      updated_at = v_now
  WHERE id = v_pay.id;

  -- CRITICAL: Never revert Sale Finalized purchases and NEVER alter public.properties.availability!
  UPDATE public.purchases
  SET payment_status = v_next_status,
      purchase_status = CASE
        WHEN purchase_status = 'Sale Finalized' THEN 'Sale Finalized'
        ELSE 'Refunded'
      END,
      updated_at = v_now
  WHERE payment_id = v_pay.id;

  IF v_pay.user_id IS NOT NULL AND v_pay.status <> 'Refunded' THEN
    INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
    VALUES (
      v_pay.user_id,
      CASE WHEN p_is_processed THEN 'Purchase Refund Processed' ELSE 'Purchase Refund Initiated' END,
      format(
        'A refund of ₹%s for "%s" has been %s (Refund ID: %s).',
        to_char(COALESCE(p_refund_amount, v_pay.amount), 'FM999,999,999,990'),
        v_pay.property_name,
        CASE WHEN p_is_processed THEN 'processed' ELSE 'initiated' END,
        p_refund_id
      ),
      'info',
      'payment',
      v_pay.id
    );
  END IF;

  RETURN jsonb_build_object('found', true, 'status', v_next_status, 'refundId', p_refund_id);
END;
$$;

-- 7F. Record Verified Offline Settlement Evidence for an Approved Request to Purchase (Admin-Only)
CREATE OR REPLACE FUNCTION public.record_verified_settlement(
  p_purchase_id TEXT,
  p_settlement_method TEXT,
  p_settlement_reference TEXT,
  p_settled_amount NUMERIC,
  p_settlement_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pur public.purchases%ROWTYPE;
  v_prop public.properties%ROWTYPE;
  v_clean_ref TEXT;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF NOT (auth.role() = 'service_role' OR public.is_admin()) THEN
    RAISE EXCEPTION 'Only an Administrator may verify offline settlement evidence.';
  END IF;

  IF p_settlement_method NOT IN ('bank_transfer', 'escrow', 'mortgage_disbursement') THEN
    RAISE EXCEPTION 'Invalid offline settlement method "%".', p_settlement_method;
  END IF;

  v_clean_ref := trim(COALESCE(p_settlement_reference, ''));
  IF length(v_clean_ref) < 6 THEN
    RAISE EXCEPTION 'A valid settlement / UTR / escrow reference (min 6 characters) is required.';
  END IF;

  SELECT * INTO v_pur
  FROM public.purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase record not found.';
  END IF;

  IF v_pur.purchase_method <> 'request_to_purchase' OR v_pur.request_status <> 'Approved' THEN
    RAISE EXCEPTION 'Settlement evidence can only be recorded for Approved Purchase Requests.';
  END IF;

  IF v_pur.purchase_status IN ('Sale Finalized', 'Rejected', 'Cancelled', 'Refunded', 'Conflict - Refund Required') THEN
    RAISE EXCEPTION 'Cannot verify settlement for purchase in "%" state.', v_pur.purchase_status;
  END IF;

  IF v_pur.settlement_verified = true THEN
    RAISE EXCEPTION 'Settlement has already been verified for this purchase.';
  END IF;

  IF p_settled_amount IS NULL OR p_settled_amount <> v_pur.amount THEN
    RAISE EXCEPTION 'Settled amount (₹%) must match the agreed purchase amount (₹%).',
      COALESCE(p_settled_amount, 0), v_pur.amount;
  END IF;

  SELECT * INTO v_prop
  FROM public.properties
  WHERE id = v_pur.property_id
  FOR UPDATE;

  IF NOT FOUND OR v_prop.availability NOT IN ('Available', 'Under Offer') THEN
    RAISE EXCEPTION 'Property "%" is not available for settlement verification.', COALESCE(v_prop.name, v_pur.property_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE property_id = v_pur.property_id
      AND is_demo = false
      AND status IN ('Authorized', 'Captured', 'Verified', 'Completed')
  ) THEN
    RAISE EXCEPTION 'An active online Razorpay payment already exists for this property.';
  END IF;

  UPDATE public.purchases
  SET settlement_verified = true,
      settlement_type = p_settlement_method,
      settlement_reference = v_clean_ref,
      settlement_verified_by = auth.uid(),
      settlement_verified_at = v_now,
      settlement_notes = NULLIF(trim(COALESCE(p_settlement_notes, '')), ''),
      payment_status = 'Verified',
      purchase_status = 'Payment Verified',
      transaction_id = v_clean_ref,
      updated_at = v_now
  WHERE id = v_pur.id;

  INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
  VALUES (
    v_pur.user_id,
    'Settlement Evidence Verified',
    format('Administrator verified your settlement reference (%s) for "%s". Ready for final sale closing.', v_clean_ref, v_pur.property_name),
    'success',
    'purchase',
    v_pur.id
  );

  RETURN jsonb_build_object(
    'verified', true,
    'purchaseId', v_pur.id,
    'settlementReference', v_clean_ref,
    'purchaseStatus', 'Payment Verified'
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Another buyer has already recorded verified payment or settlement for this property.';
END;
$$;

-- 7G. Authorized Final Sale Finalization (Event C: Requires Verified Settlement + Atomic Sold Lock)
CREATE OR REPLACE FUNCTION public.finalize_property_sale(
  p_purchase_id TEXT,
  p_closing_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pur public.purchases%ROWTYPE;
  v_prop public.properties%ROWTYPE;
  v_pay public.payments%ROWTYPE;
  v_owner_profile_id UUID;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF NOT (auth.role() = 'service_role' OR public.is_admin()) THEN
    RAISE EXCEPTION 'Only an Administrator may finalize legal property sales.';
  END IF;

  SELECT * INTO v_pur
  FROM public.purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase record not found.';
  END IF;

  IF v_pur.purchase_status = 'Sale Finalized' THEN
    RAISE EXCEPTION 'This purchase has already been finalized.';
  END IF;

  IF v_pur.purchase_status IN ('Pending', 'Approved', 'Rejected', 'Cancelled', 'Failed', 'Expired', 'Refunded', 'Conflict - Refund Required', 'Payment Pending') THEN
    RAISE EXCEPTION 'Cannot finalize purchase in "%" state; verified payment or verified settlement evidence is required.', v_pur.purchase_status;
  END IF;

  -- Strictly enforce verified settlement evidence (Approved requests alone NEVER pass!)
  IF v_pur.settlement_verified IS DISTINCT FROM true
     OR length(trim(COALESCE(v_pur.settlement_reference, ''))) = 0
     OR COALESCE(v_pur.payment_status, '') NOT IN ('Verified', 'Completed') THEN
    RAISE EXCEPTION 'Verified payment or verified offline settlement evidence is mandatory before finalizing sale.';
  END IF;

  IF v_pur.purchase_method = 'online_payment' OR v_pur.payment_id IS NOT NULL THEN
    SELECT * INTO v_pay
    FROM public.payments
    WHERE id = v_pur.payment_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_pay.status NOT IN ('Verified', 'Completed')
       OR v_pay.gateway_payment_id IS NULL
       OR v_pay.conflict_detected = true THEN
      RAISE EXCEPTION 'Linked Razorpay payment is not verified/conflict-free.';
    END IF;
  END IF;

  IF v_pur.purchase_method = 'request_to_purchase' AND COALESCE(v_pur.request_status, '') <> 'Approved' THEN
    RAISE EXCEPTION 'Purchase request must be Approved before finalizing sale.';
  END IF;

  SELECT * INTO v_prop
  FROM public.properties
  WHERE id = v_pur.property_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target property record not found.';
  END IF;

  IF v_prop.availability NOT IN ('Available', 'Under Offer') THEN
    RAISE EXCEPTION 'Cannot finalize sale: property "%" is currently "%".',
      v_prop.name, v_prop.availability;
  END IF;

  UPDATE public.properties
  SET availability = 'Sold'
  WHERE id = v_prop.id
    AND availability IN ('Available', 'Under Offer');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Concurrent finalization prevented: property was already sold.';
  END IF;

  -- Transaction-local GUCs permit ONLY this RPC to enter Sale Finalized & Request Completed
  PERFORM set_config('luxe.allow_sale_finalization', 'on', true);
  PERFORM set_config('luxe.allow_request_completion', 'on', true);

  UPDATE public.purchases
  SET purchase_status = 'Sale Finalized',
      request_status = CASE WHEN purchase_request_id IS NOT NULL THEN 'Completed' ELSE request_status END,
      finalized_at = v_now,
      finalized_by = auth.uid(),
      closing_notes = NULLIF(trim(COALESCE(p_closing_notes, '')), ''),
      updated_at = v_now
  WHERE id = v_pur.id;

  IF v_pur.purchase_request_id IS NOT NULL THEN
    UPDATE public.purchase_requests
    SET status = 'Completed',
        updated_at = v_now
    WHERE id = v_pur.purchase_request_id;
  END IF;

  UPDATE public.purchase_requests
  SET status = 'Rejected',
      decision_notes = 'Property sale was finalized with another buyer.',
      reviewed_by = COALESCE(reviewed_by, auth.uid()),
      reviewer_role = COALESCE(reviewer_role, 'admin'),
      reviewed_at = COALESCE(reviewed_at, v_now),
      updated_at = v_now
  WHERE property_id = v_prop.id
    AND id IS DISTINCT FROM v_pur.purchase_request_id
    AND status = 'Pending';

  INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
  VALUES (
    v_pur.user_id,
    'Sale Finalized — Ownership Transfer Approved',
    format('Congratulations! The legal sale of "%s" has been finalized by administration and marked Sold.', v_prop.name),
    'success',
    'purchase',
    v_pur.id
  );

  IF v_prop.owner_id IS NOT NULL THEN
    SELECT id INTO v_owner_profile_id
    FROM public.profiles
    WHERE owner_id = v_prop.owner_id AND role = 'owner'
    LIMIT 1;

    IF v_owner_profile_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
      VALUES (
        v_owner_profile_id,
        'Property Sale Finalized',
        format('Sale finalization completed for "%s" (%s). Property status updated to Sold.', v_prop.name, v_pur.buyer_name),
        'success',
        'purchase',
        v_pur.id
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'finalized', true,
    'purchaseId', v_pur.id,
    'propertyId', v_prop.id,
    'availability', 'Sold',
    'purchaseStatus', 'Sale Finalized'
  );
END;
$$;

-- Strict Function & Trigger Permissions
REVOKE ALL ON FUNCTION public.protect_purchase_request_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_payment_status_transitions() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_purchases_lifecycle_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_purchase_from_request() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_notification_update() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.reserve_property_checkout(TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_property_checkout(TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.release_payment_reservation(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_payment_reservation(TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_verified_razorpay_payment(TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_verified_razorpay_payment(TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.mark_razorpay_payment_failed(TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_razorpay_payment_failed(TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.record_razorpay_refund(TEXT, TEXT, NUMERIC, TEXT, UUID, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_razorpay_refund(TEXT, TEXT, NUMERIC, TEXT, UUID, BOOLEAN, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.record_verified_settlement(TEXT, TEXT, TEXT, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_verified_settlement(TEXT, TEXT, TEXT, NUMERIC, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.finalize_property_sale(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_property_sale(TEXT, TEXT) TO authenticated, service_role;

-- ==============================================================================
-- 8. TABLE GRANTS & STRICT ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

ALTER TABLE public.purchase_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.purchase_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_requests TO authenticated, service_role;

DROP POLICY IF EXISTS "Purchase requests select policy" ON public.purchase_requests;
CREATE POLICY "Purchase requests select policy"
ON public.purchase_requests
FOR SELECT
TO authenticated, service_role
USING (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
  OR (public.is_owner() AND owner_id = public.get_current_owner_id())
);

DROP POLICY IF EXISTS "Purchase requests buyer insert policy" ON public.purchase_requests;
CREATE POLICY "Purchase requests buyer insert policy"
ON public.purchase_requests
FOR INSERT
TO authenticated
WITH CHECK (
  public.is_admin()
  OR (
    auth.uid() = user_id
    AND auth.jwt()->>'email' IS NOT NULL
    AND lower(buyer_email) = lower(auth.jwt()->>'email')
    AND status = 'Pending'
    AND EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = purchase_requests.property_id
        AND p.availability = 'Available'
    )
  )
);

DROP POLICY IF EXISTS "Purchase requests update policy" ON public.purchase_requests;
CREATE POLICY "Purchase requests update policy"
ON public.purchase_requests
FOR UPDATE
TO authenticated, service_role
USING (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
  OR (public.is_owner() AND owner_id = public.get_current_owner_id())
)
WITH CHECK (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
  OR (public.is_owner() AND owner_id = public.get_current_owner_id())
);

DROP POLICY IF EXISTS "Purchase requests admin delete policy" ON public.purchase_requests;
CREATE POLICY "Purchase requests admin delete policy"
ON public.purchase_requests
FOR DELETE
TO authenticated, service_role
USING (auth.role() = 'service_role' OR public.is_admin());

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payments FROM PUBLIC, anon;
GRANT SELECT ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
GRANT DELETE ON public.payments TO authenticated;

DROP POLICY IF EXISTS "Payments select policy" ON public.payments;
CREATE POLICY "Payments select policy"
ON public.payments
FOR SELECT
TO authenticated, service_role
USING (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
  OR (
    customer_email IS NOT NULL
    AND auth.jwt()->>'email' IS NOT NULL
    AND lower(customer_email) = lower(auth.jwt()->>'email')
  )
);

DROP POLICY IF EXISTS "Payments insert server only" ON public.payments;
CREATE POLICY "Payments insert server only"
ON public.payments
FOR INSERT
TO service_role
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Payments update server only" ON public.payments;
CREATE POLICY "Payments update server only"
ON public.payments
FOR UPDATE
TO service_role
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Payments admin delete" ON public.payments;
CREATE POLICY "Payments admin delete"
ON public.payments
FOR DELETE
TO authenticated, service_role
USING (auth.role() = 'service_role' OR public.is_admin());

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_webhook_events TO service_role;

DROP POLICY IF EXISTS "Webhook events service role only" ON public.payment_webhook_events;
CREATE POLICY "Webhook events service role only"
ON public.payment_webhook_events
FOR ALL
TO service_role
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.purchases FROM PUBLIC, anon;
GRANT SELECT, DELETE ON public.purchases TO authenticated;
GRANT ALL ON public.purchases TO service_role;

DROP POLICY IF EXISTS "Purchases select policy" ON public.purchases;
CREATE POLICY "Purchases select policy"
ON public.purchases
FOR SELECT
TO authenticated, service_role
USING (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
  OR (public.is_owner() AND owner_id = public.get_current_owner_id())
);

DROP POLICY IF EXISTS "Purchases insert server only" ON public.purchases;
CREATE POLICY "Purchases insert server only"
ON public.purchases
FOR INSERT
TO service_role
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Purchases update server only" ON public.purchases;
CREATE POLICY "Purchases update server only"
ON public.purchases
FOR UPDATE
TO service_role
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Purchases admin delete" ON public.purchases;
CREATE POLICY "Purchases admin delete"
ON public.purchases
FOR DELETE
TO authenticated, service_role
USING (auth.role() = 'service_role' OR public.is_admin());

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM PUBLIC, anon;
GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

DROP POLICY IF EXISTS "Notifications select own or admin" ON public.notifications;
CREATE POLICY "Notifications select own or admin"
ON public.notifications
FOR SELECT
TO authenticated, service_role
USING (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
);

DROP POLICY IF EXISTS "Notifications insert server or admin" ON public.notifications;
CREATE POLICY "Notifications insert server or admin"
ON public.notifications
FOR INSERT
TO authenticated, service_role
WITH CHECK (
  auth.role() = 'service_role'
  OR public.is_admin()
);

DROP POLICY IF EXISTS "Notifications update own read status" ON public.notifications;
CREATE POLICY "Notifications update own read status"
ON public.notifications
FOR UPDATE
TO authenticated, service_role
USING (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
)
WITH CHECK (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
);

DROP POLICY IF EXISTS "Notifications admin delete" ON public.notifications;
CREATE POLICY "Notifications admin delete"
ON public.notifications
FOR DELETE
TO authenticated, service_role
USING (
  auth.role() = 'service_role'
  OR public.is_admin()
  OR auth.uid() = user_id
);

COMMIT;
