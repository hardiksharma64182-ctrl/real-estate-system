-- ==============================================================================
-- LUXE ESTATE: Proposed Bookings RLS Migration (Review Before Applying)
-- Restores authenticated Buyer & Admin RLS policies on public.bookings while
-- preserving existing Owner policies ("Owners view own property bookings" and
-- "Owners update own property bookings").
-- Does NOT allow anonymous (anon) access, role spoofing, or status spoofing.
-- ==============================================================================

BEGIN;

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.bookings FROM anon;

-- 1. Select: Buyers see only their own bookings; Admins see all bookings
-- (Owners remain authorized via existing "Owners view own property bookings" policy)
DROP POLICY IF EXISTS "Bookings select policy" ON public.bookings;
CREATE POLICY "Bookings select policy"
ON public.bookings
FOR SELECT
TO authenticated
USING (
  public.is_admin()
  OR auth.uid() = user_id
  OR (
    customer_email IS NOT NULL
    AND lower(customer_email) = lower(auth.jwt()->>'email')
  )
);

-- 2. Insert: Authenticated users may insert only their own 'Pending' booking
-- for an existing property (Admins may insert on behalf of bookings)
DROP POLICY IF EXISTS "Bookings insert authenticated" ON public.bookings;
CREATE POLICY "Bookings insert authenticated"
ON public.bookings
FOR INSERT
TO authenticated
WITH CHECK (
  public.is_admin()
  OR (
    user_id = auth.uid()
    AND customer_email IS NOT NULL
    AND lower(customer_email) = lower(auth.jwt()->>'email')
    AND status = 'Pending'
    AND EXISTS (
      SELECT 1
      FROM public.properties p
      WHERE p.id = bookings.property_id
    )
  )
);

-- 3. Update: Admins can update any booking
-- (Owners remain authorized via existing "Owners update own property bookings" policy)
DROP POLICY IF EXISTS "Bookings admin update" ON public.bookings;
CREATE POLICY "Bookings admin update"
ON public.bookings
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4. Delete: Admins ONLY
DROP POLICY IF EXISTS "Bookings admin delete" ON public.bookings;
CREATE POLICY "Bookings admin delete"
ON public.bookings
FOR DELETE
TO authenticated
USING (public.is_admin());

COMMIT;
