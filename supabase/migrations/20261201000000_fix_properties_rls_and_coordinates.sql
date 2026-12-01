-- ==============================================================================
-- LUXE ESTATE: Properties RLS Restoration & Map Coordinate Columns
-- 1. Adds nullable latitude and longitude columns with valid coordinate bounds.
-- 2. Restores missing SELECT and Admin policies on public.properties so
--    INSERT ... RETURNING * (.insert().select()) and public/admin reads work
--    without weakening existing Owner RLS policies or security triggers.
-- Safe to re-run; preserves all existing records, roles, and owner policies.
-- ==============================================================================

BEGIN;

-- 1. Add coordinate columns for Google Maps property location storage
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'properties_latitude_range_check'
      AND conrelid = 'public.properties'::regclass
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_latitude_range_check
      CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'properties_longitude_range_check'
      AND conrelid = 'public.properties'::regclass
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_longitude_range_check
      CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180));
  END IF;
END $$;

-- 2. Ensure RLS remains enabled on public.properties
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;

-- 3. Restore public SELECT policy (required for showcase listings and .insert().select())
DROP POLICY IF EXISTS "Properties public read" ON public.properties;
CREATE POLICY "Properties public read"
ON public.properties
FOR SELECT
USING (true);

-- 4. Restore Admin management policies without altering existing Owner policies
DROP POLICY IF EXISTS "Admins insert properties" ON public.properties;
CREATE POLICY "Admins insert properties"
ON public.properties
FOR INSERT
TO authenticated
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins update properties" ON public.properties;
CREATE POLICY "Admins update properties"
ON public.properties
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins delete properties" ON public.properties;
CREATE POLICY "Admins delete properties"
ON public.properties
FOR DELETE
TO authenticated
USING (public.is_admin());

COMMIT;
