-- ==============================================================================
-- LUXE ESTATE - PHASE 1 (CORRECTED): PROPERTY-SCOPED STORAGE RLS & GALLERY
-- Target Project: figgpqouvdigjcnkpiri
-- Status: PREPARED FOR USER REVIEW ONLY (NOT EXECUTED IN PRODUCTION)
--
-- Security Guarantees:
--   1. Public read-only viewing for 'property-images' bucket.
--   2. Admins (public.is_admin()) can upload, update, and delete property images.
--   3. Owners (public.is_owner()) can upload and update ONLY inside:
--        a) properties/<property_id>/<filename> where properties.owner_id = get_current_owner_id()
--        b) owners/<get_current_owner_id()>/drafts/<filename> (for brand-new listings before ID insert)
--      Owners CANNOT upload to flat paths, other owners' folders, or other owners' properties.
--      Owners CANNOT delete storage objects (Admin-only DELETE).
--   4. Strictly enforces 10 MB bucket file limit, non-SVG MIME types (JPEG/PNG/WebP),
--      canonical path format, and anti-traversal checks (no '..' or '//').
--   5. Preserves existing public.properties.image column & adds non-destructive images TEXT[].
-- ==============================================================================

BEGIN;

-- 1. Provision property-images bucket (public read, 10 MB limit, strictly JPEG/PNG/WebP)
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

-- 2. Helper function to validate property-scoped upload/update path ownership without RLS recursion
CREATE OR REPLACE FUNCTION public.can_manage_property_image_object(object_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, storage, pg_temp
AS $$
DECLARE
  clean_name TEXT;
  folder_parts TEXT[];
  caller_owner_id TEXT;
  target_property_id TEXT;
BEGIN
  IF object_name IS NULL OR length(trim(object_name)) = 0 THEN
    RETURN false;
  END IF;

  clean_name := trim(object_name);

  -- Reject path traversal, leading/double slashes, backslashes, or non-image extensions
  IF clean_name LIKE '/%' OR clean_name LIKE '%..%' OR clean_name LIKE '%//%' OR clean_name LIKE '%\%' THEN
    RETURN false;
  END IF;

  IF lower(storage.extension(clean_name)) NOT IN ('jpg', 'jpeg', 'png', 'webp') THEN
    RETURN false;
  END IF;

  -- Require valid canonical storage path structure:
  --   properties/<property_id>/<file>.<ext>
  --   owners/<owner_id>/drafts/<file>.<ext>
  --   admin/<scope>/<file>.<ext> (Admin only)
  folder_parts := storage.foldername(clean_name);
  IF folder_parts IS NULL THEN
    RETURN false;
  END IF;

  -- Admin may manage images across properties/<id>/, owners/<id>/drafts/, and admin/drafts/
  IF public.is_admin() THEN
    RETURN (
      clean_name ~ '^properties/[A-Za-z0-9_-]+/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'
      OR clean_name ~ '^owners/[A-Za-z0-9_-]+/drafts/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'
      OR clean_name ~ '^admin/drafts/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'
    );
  END IF;

  -- Owner verification
  caller_owner_id := public.get_current_owner_id();
  IF caller_owner_id IS NULL THEN
    RETURN false;
  END IF;

  -- Case A: Existing property upload -> properties/<property_id>/<filename>
  IF array_length(folder_parts, 1) = 2
     AND folder_parts[1] = 'properties'
     AND clean_name ~ '^properties/[A-Za-z0-9_-]+/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$' THEN
    target_property_id := folder_parts[2];
    RETURN EXISTS (
      SELECT 1
      FROM public.properties p
      WHERE p.id = target_property_id
        AND p.owner_id = caller_owner_id
    );
  END IF;

  -- Case B: Draft upload for new property before DB insert -> owners/<owner_id>/drafts/<filename>
  IF array_length(folder_parts, 1) = 3
     AND folder_parts[1] = 'owners'
     AND folder_parts[2] = caller_owner_id
     AND folder_parts[3] = 'drafts'
     AND clean_name ~ '^owners/[A-Za-z0-9_-]+/drafts/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_manage_property_image_object(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_property_image_object(TEXT) TO authenticated;

-- 3. Storage RLS policies on storage.objects for property-images only
DROP POLICY IF EXISTS "Public Read Property Images" ON storage.objects;
CREATE POLICY "Public Read Property Images"
ON storage.objects
FOR SELECT
USING (bucket_id = 'property-images');

DROP POLICY IF EXISTS "Admin and Agent Upload Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Authorized Upload Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Admin and Owner Upload Property Images" ON storage.objects;
CREATE POLICY "Admin and Owner Upload Property Images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'property-images'
  AND public.can_manage_property_image_object(name)
  AND (
    metadata IS NOT NULL
    AND metadata->>'mimetype' IN ('image/jpeg', 'image/png', 'image/webp')
  )
);

DROP POLICY IF EXISTS "Admin and Agent Update Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Authorized Update Property Images" ON storage.objects;
DROP POLICY IF EXISTS "Admin and Owner Update Property Images" ON storage.objects;
CREATE POLICY "Admin and Owner Update Property Images"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'property-images'
  AND public.can_manage_property_image_object(name)
)
WITH CHECK (
  bucket_id = 'property-images'
  AND public.can_manage_property_image_object(name)
  AND (
    metadata IS NOT NULL
    AND metadata->>'mimetype' IN ('image/jpeg', 'image/png', 'image/webp')
  )
);

DROP POLICY IF EXISTS "Admin Delete Property Images" ON storage.objects;
CREATE POLICY "Admin Delete Property Images"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'property-images'
  AND public.is_admin()
);

-- 4. Preserve existing public.properties.image column and add non-destructive gallery array column
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS images TEXT[] DEFAULT '{}'::text[];

COMMIT;
