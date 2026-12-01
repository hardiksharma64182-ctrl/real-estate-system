-- ==============================================================================
-- LUXE ESTATE: Public Aggregate Platform Statistics RPC (No PII Exposed)
-- Returns ONLY aggregate counts from Supabase:
--   1. total_properties   (COUNT from public.properties)
--   2. registered_owners  (COUNT from public.owners)
--   3. registered_buyers  (COUNT from public.profiles WHERE role = 'customer')
-- Preserves all RLS policies on public.profiles and exposes zero personal data.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_platform_stats()
RETURNS TABLE (
  total_properties INTEGER,
  registered_owners INTEGER,
  registered_buyers INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    (SELECT COUNT(*)::integer FROM public.properties) AS total_properties,
    (SELECT COUNT(*)::integer FROM public.owners) AS registered_owners,
    (SELECT COUNT(*)::integer FROM public.profiles WHERE role = 'customer') AS registered_buyers;
$$;

REVOKE ALL ON FUNCTION public.get_public_platform_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_platform_stats() TO anon, authenticated;

COMMIT;
