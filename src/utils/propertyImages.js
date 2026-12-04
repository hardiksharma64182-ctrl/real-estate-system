import { getSupabaseConfig } from '../services/supabaseClient';

const STORAGE_BUCKET = 'property-images';

const KNOWN_NON_IMAGE_HOSTS = [
  'images.google.com',
  'www.google.com',
  'google.com',
];

/**
 * Returns true if the URL is known to be a web viewer/search page rather than a direct image file.
 */
export const isKnownNonImagePageUrl = (rawValue) => {
  if (!rawValue || typeof rawValue !== 'string') return false;
  const trimmed = rawValue.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (KNOWN_NON_IMAGE_HOSTS.includes(host)) return true;
    // Viewer links without an image file extension on kommodo.ai/i/* or drive.google.com/file/*
    if (host.endsWith('kommodo.ai') && /^\/i\/[^/.]+$/i.test(parsed.pathname)) {
      return true;
    }
    if (host === 'drive.google.com' && parsed.pathname.includes('/file/')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

/**
 * Resolves a single raw image value (full URL, Supabase Storage path, or signed path)
 * into a browser-loadable URL, or returns null when empty/invalid.
 */
export const resolvePropertyImageUrl = (rawValue) => {
  if (!rawValue) return null;

  if (typeof rawValue === 'object') {
    const nested = rawValue.url || rawValue.src || rawValue.publicUrl || rawValue.path;
    return resolvePropertyImageUrl(nested);
  }

  const trimmed = String(rawValue).trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
    return null;
  }

  // Allow safe data URLs or explicit http(s) URLs
  if (/^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i.test(trimmed)) {
    return trimmed;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    if (isKnownNonImagePageUrl(trimmed)) {
      return null;
    }
    try {
      const parsed = new URL(trimmed);
      // Normalize Supabase storage authenticated/signed paths into public URL if targeting property-images
      const storageMatch = parsed.pathname.match(
        /\/storage\/v1\/object\/(?:public|sign|authenticated)\/property-images\/(.+)/i
      );
      if (storageMatch && storageMatch[1]) {
        const cleanObjectPath = storageMatch[1].replace(/^\/+/, '');
        return `${parsed.origin}/storage/v1/object/public/${STORAGE_BUCKET}/${cleanObjectPath}`;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  // Resolve relative storage object paths (e.g. "properties/img.jpg" or "property-images/properties/img.jpg")
  const { supabaseUrl } = getSupabaseConfig();
  if (supabaseUrl) {
    const cleanBase = supabaseUrl.replace(/\/+$/, '');
    const cleanPath = trimmed
      .replace(/^\/+/, '')
      .replace(/^storage\/v1\/object\/public\//i, '')
      .replace(/^property-images\//i, '');
    if (cleanPath) {
      return `${cleanBase}/storage/v1/object/public/${STORAGE_BUCKET}/${cleanPath}`;
    }
  }

  return null;
};

/**
 * Extracts a deduplicated list of resolved image URLs from a property record.
 * Supports `image`, `image_url`, `photo`, `images`, `photos`, and `gallery`.
 */
export const getPropertyImages = (property) => {
  if (!property || typeof property !== 'object') return [];

  const candidates = [];

  const pushEntry = (val) => {
    if (!val) return;
    if (Array.isArray(val)) {
      val.forEach(pushEntry);
      return;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            parsed.forEach(pushEntry);
            return;
          }
        } catch {
          // Treat as regular string if JSON parse fails
        }
      }
      if (trimmed.includes('\n')) {
        trimmed.split('\n').forEach((line) => pushEntry(line));
        return;
      }
      const resolved = resolvePropertyImageUrl(trimmed);
      if (resolved) candidates.push(resolved);
      return;
    }
    if (typeof val === 'object') {
      const resolved = resolvePropertyImageUrl(val);
      if (resolved) candidates.push(resolved);
    }
  };

  pushEntry(property.image);
  pushEntry(property.image_url);
  pushEntry(property.photo);
  pushEntry(property.images);
  pushEntry(property.photos);
  pushEntry(property.gallery);

  return Array.from(new Set(candidates));
};

/**
 * Returns the primary cover image URL for a property, or null if unavailable.
 */
export const getPrimaryPropertyImage = (property) => {
  const list = getPropertyImages(property);
  return list[0] || null;
};
