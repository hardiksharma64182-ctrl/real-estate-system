const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmap.org';
const MIN_REQUEST_INTERVAL_MS = 1100;

const searchCache = new Map();
const reverseCache = new Map();

let lastRequestTime = 0;
let rateLimitQueue = Promise.resolve();

/**
 * Enforces Nominatim's usage policy of at most 1 request per second across all
 * forward and reverse geocoding calls in this client session.
 */
function scheduleRateLimited(taskFn, signal) {
  const run = async () => {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const elapsed = Date.now() - lastRequestTime;
    const waitMs = Math.max(0, MIN_REQUEST_INTERVAL_MS - elapsed);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    lastRequestTime = Date.now();
    return taskFn();
  };

  const next = rateLimitQueue.then(run, run);
  rateLimitQueue = next.catch(() => {});
  return next;
}

/**
 * Extracts normalized city and street address fields from a Nominatim result.
 */
export function extractNominatimAddressParts(result) {
  const addr = result?.address || {};

  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.city_district ||
    addr.suburb ||
    addr.county ||
    addr.state_district ||
    addr.state ||
    '';

  const streetLine = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
  const areaLine = [
    streetLine || addr.neighbourhood || addr.suburb,
    city,
    addr.state,
    addr.postcode,
    addr.country,
  ]
    .filter(Boolean)
    .filter((item, idx, arr) => arr.indexOf(item) === idx)
    .join(', ');

  const streetAddress = result?.display_name || areaLine || '';
  return { city, streetAddress };
}

/**
 * Forward geocodes an address or landmark query via Nominatim.
 */
export async function searchNominatim(query, { limit = 5, signal } = {}) {
  const cleanQuery = typeof query === 'string' ? query.trim() : '';
  if (!cleanQuery) return [];

  const cacheKey = `${cleanQuery.toLowerCase()}::${limit}`;
  if (searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey);
  }

  const results = await scheduleRateLimited(async () => {
    const params = new URLSearchParams({
      q: cleanQuery,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(limit),
    });

    const response = await fetch(`${NOMINATIM_BASE_URL}/search?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (response.status === 429) {
      throw new Error('Geocoding rate limit reached. Please wait a moment and try again.');
    }
    if (!response.ok) {
      throw new Error(`Address lookup failed (HTTP ${response.status}).`);
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  }, signal);

  searchCache.set(cacheKey, results);
  return results;
}

/**
 * Reverse geocodes latitude/longitude coordinates via Nominatim.
 */
export async function reverseNominatim(lat, lng, { signal } = {}) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
    return null;
  }

  const cacheKey = `${latNum.toFixed(5)},${lngNum.toFixed(5)}`;
  if (reverseCache.has(cacheKey)) {
    return reverseCache.get(cacheKey);
  }

  const data = await scheduleRateLimited(async () => {
    const params = new URLSearchParams({
      lat: String(latNum),
      lon: String(lngNum),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '18',
    });

    const response = await fetch(`${NOMINATIM_BASE_URL}/reverse?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (response.status === 429) {
      throw new Error('Geocoding rate limit reached. Coordinates were saved.');
    }
    if (!response.ok) {
      throw new Error(`Reverse geocoding failed (HTTP ${response.status}).`);
    }

    const json = await response.json();
    return json?.error ? null : json;
  }, signal);

  if (data) {
    reverseCache.set(cacheKey, data);
  }
  return data;
}
