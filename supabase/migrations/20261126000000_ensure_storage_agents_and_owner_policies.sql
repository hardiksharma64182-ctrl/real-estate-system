-- ==============================================================================
-- LUXE ESTATE: Non-destructive Storage & Owner Policy Migration
-- Roles supported: Admin, Owner, Buyer (customer)
-- 1. Ensures property-images storage bucket exists (10MB limit, non-SVG only)
-- 2. Configures secure storage.objects policies for Admin & Owner (no Agent refs)
-- Safe to re-run; does not delete or truncate any tables or records.
-- ==============================================================================

BEGIN;

-- 1. Ensure property-images bucket exists (public read, 10MB limit, strictly non-SVG)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'property-images',
  'property-images',
  true,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 2. Replace storage.objects policies for property-images with verified Admin & Owner policies
DROP POLICY IF EXISTS "Public Read Property Images" ON storage.objects;
CREATE POLICY "Public Read Property Images"
ON storage.objects FOR SELECT
USING (bucket_id = 'property-images');

DROP POLICY IF EXISTS "Admin and Agent Upload Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Authorized Upload Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Admin and Owner Upload Property Images" ON storage.objects;
CREATE POLICY "Admin and Owner Upload Property Images"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'property-images'
  AND (public.is_admin() OR public.is_owner())
  AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
  AND (metadata->>'mimetype' IN ('image/jpeg', 'image/png', 'image/webp'))
);

DROP POLICY IF EXISTS "Admin and Agent Update Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Authorized Update Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Admin and Owner Update Property Images" ON storage.objects;
CREATE POLICY "Admin and Owner Update Property Images"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'property-images'
  AND (public.is_admin() OR public.is_owner())
)
WITH CHECK (
  bucket_id = 'property-images'
  AND (public.is_admin() OR public.is_owner())
  AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
);

DROP POLICY IF EXISTS "Admin Delete Property Images" ON storage.objects;
CREATE POLICY "Admin Delete Property Images"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'property-images'
  AND public.is_admin()
);

COMMIT;
