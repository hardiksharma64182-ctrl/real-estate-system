// Supabase Edge Function: verify-portal-otp
// Deploy with: supabase functions deploy verify-portal-otp --no-verify-jwt
// Required server secrets (never expose in frontend):
//   SUPABASE_URL
//   SUPABASE_PUBLISHABLE_KEYS (or SUPABASE_ANON_KEY fallback)
//   SUPABASE_SECRET_KEYS (or SUPABASE_SERVICE_ROLE_KEY fallback)
//   OTP_HASH_PEPPER (mandatory dedicated HMAC-SHA-256 secret pepper, >= 32 chars)
// Optional:
//   ALLOWED_ORIGINS (comma-separated list of approved browser origins)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://real-estate-system-nine.vercel.app',
  'https://real-estate-system-kmp7y3www-asaas2.vercel.app',
  'http://localhost:5173',
];
const LOCAL_DEV_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

const MAX_BODY_BYTES = 1024;
const MIN_PEPPER_LENGTH = 32;
const VALID_PORTALS = new Set(['admin', 'owner', 'customer']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getFirstKey(raw: string | undefined): string {
  const trimmed = raw?.trim() || '';
  if (!trimmed) return '';

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const first = parsed.find((v): v is string => typeof v === 'string' && v.trim().length > 0);
        return first ? first.trim() : '';
      }
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        if (typeof record.default === 'string' && record.default.trim()) {
          return record.default.trim();
        }
        const first = Object.values(record).find(
          (v): v is string => typeof v === 'string' && v.trim().length > 0
        );
        return first ? first.trim() : '';
      }
      return '';
    } catch {
      return '';
    }
  }

  return trimmed.split(',')[0]?.trim() || '';
}

function isLocalSupabaseUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal|kong)(:|\/|$)/i.test(
    url.trim()
  );
}

function getAllowedOrigins(isHosted: boolean): Set<string> {
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const origins = new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
  if (!isHosted) {
    for (const localOrigin of LOCAL_DEV_ORIGINS) {
      origins.add(localOrigin);
    }
  }
  return origins;
}

function buildHeaders(req: Request, isHosted: boolean): { headers: Record<string, string>; originAllowed: boolean } {
  const origin = req.headers.get('origin')?.trim() || '';
  const allowedOrigins = getAllowedOrigins(isHosted);
  const originAllowed = !origin || allowedOrigins.has(origin);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  };

  if (origin && originAllowed) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }

  return { headers, originAllowed };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function isValidIpAddress(raw: string): boolean {
  const ip = raw.trim();
  if (!ip || ip.length > 45) return false;
  const v4Parts = ip.split('.');
  if (v4Parts.length === 4 && !ip.includes(':')) {
    return v4Parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
  }
  if (ip.includes(':')) {
    try {
      const parsed = new URL(`http://[${ip}]/`);
      return parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']');
    } catch {
      return false;
    }
  }
  return false;
}

function extractJwtClaimsFromSupabaseToken(accessToken: string): Record<string, unknown> | null {
  try {
    const parts = accessToken.split('.');
    if (parts.length !== 3 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const parsed = JSON.parse(atob(padded));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function hmacSha256Hex(pepper: string, domain: string, value: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pepper),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(`${domain}:${value}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readBodyWithLimit(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(combined);
}

Deno.serve(async (req) => {
  const requestId = crypto.randomUUID();
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const isHosted =
    Boolean(Deno.env.get('DENO_DEPLOYMENT_ID')) || !isLocalSupabaseUrl(supabaseUrl);
  const { headers, originAllowed } = buildHeaders(req, isHosted);

  if (!originAllowed) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, headers);
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405, headers);
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    return jsonResponse({ error: 'Content-Type must be application/json.' }, 415, headers);
  }
  if (Number(req.headers.get('content-length') || '0') > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Request payload too large.' }, 413, headers);
  }

  try {
    const rawBody = await readBodyWithLimit(req, MAX_BODY_BYTES);
    if (rawBody === null) {
      return jsonResponse({ error: 'Request payload too large.' }, 413, headers);
    }

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, headers);
    }

    const portal = String(parsed?.portal || '').trim().toLowerCase();
    const cleanEmail = String(parsed?.email || '').trim().toLowerCase();
    const cleanToken = String(parsed?.token || '').trim();

    if (!VALID_PORTALS.has(portal)) {
      return jsonResponse({ error: 'Invalid authentication portal.' }, 400, headers);
    }
    if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return jsonResponse({ error: 'Please provide a valid email address.' }, 400, headers);
    }
    if (!/^\d{6}$/.test(cleanToken)) {
      return jsonResponse(
        { error: 'Please enter the 6-digit verification code sent to your email.' },
        400,
        headers
      );
    }

    const secretKey =
      getFirstKey(Deno.env.get('SUPABASE_SECRET_KEYS')) ||
      getFirstKey(Deno.env.get('SUPABASE_SECRET_KEY')) ||
      getFirstKey(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
    const publishableKey =
      getFirstKey(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')) ||
      getFirstKey(Deno.env.get('SUPABASE_PUBLISHABLE_KEY')) ||
      getFirstKey(Deno.env.get('SUPABASE_ANON_KEY'));
    const hashPepper = Deno.env.get('OTP_HASH_PEPPER')?.trim() || '';

    if (!supabaseUrl || !secretKey || !publishableKey || hashPepper.length < MIN_PEPPER_LENGTH) {
      return jsonResponse({ error: 'Verification service is temporarily unavailable.' }, 503, headers);
    }

    const rawCfIp = req.headers.get('cf-connecting-ip')?.trim() || '';
    const hasValidCfIp = isValidIpAddress(rawCfIp);
    if (isHosted && !hasValidCfIp) {
      return jsonResponse({ error: 'Unable to verify request origin.' }, 403, headers);
    }

    const trustedIp = hasValidCfIp ? rawCfIp : 'local-dev-ip';
    const ipHash = await hmacSha256Hex(hashPepper, `portal-otp:verify:${portal}:ip`, trustedIp);
    const emailHash = await hmacSha256Hex(
      hashPepper,
      `portal-otp:verify:${portal}:email`,
      cleanEmail
    );
    const adminClient = createClient(supabaseUrl, secretKey);

    const { data: ipAllowed, error: ipErr } = await adminClient.rpc(
      'check_and_record_portal_otp_rate_limit',
      { p_bucket_key: `verify:${portal}:ip:${ipHash}`, p_max_requests: 10, p_window_seconds: 60 }
    );
    if (ipErr) return jsonResponse({ error: 'Unable to verify code right now.' }, 503, headers);
    if (!ipAllowed) {
      return jsonResponse(
        { error: 'Too many verification attempts. Please wait and try again.' },
        429,
        headers
      );
    }

    const { data: emailAllowed, error: emailErr } = await adminClient.rpc(
      'check_and_record_portal_otp_rate_limit',
      { p_bucket_key: `verify:${portal}:email:${emailHash}`, p_max_requests: 5, p_window_seconds: 60 }
    );
    if (emailErr) return jsonResponse({ error: 'Unable to verify code right now.' }, 503, headers);
    if (!emailAllowed) {
      return jsonResponse(
        { error: 'Too many verification attempts. Please wait and try again.' },
        429,
        headers
      );
    }

    let expectedAdminId: string | null = null;
    let ownerId: string | null = null;

    if (portal === 'admin') {
      const { data: adminId, error: adminErr } = await adminClient.rpc(
        'find_unique_admin_by_email',
        { p_email: cleanEmail }
      );
      if (adminErr) return jsonResponse({ error: 'Unable to verify code right now.' }, 503, headers);
      if (!adminId) return jsonResponse({ error: 'Invalid or expired verification code.' }, 401, headers);
      expectedAdminId = String(adminId);
    } else if (portal === 'owner') {
      const { data: foundOwnerId, error: ownerErr } = await adminClient.rpc(
        'find_unique_owner_by_email',
        { p_email: cleanEmail }
      );
      if (ownerErr) return jsonResponse({ error: 'Unable to verify code right now.' }, 503, headers);
      if (!foundOwnerId) {
        return jsonResponse({ error: 'Invalid or expired verification code.' }, 401, headers);
      }
      ownerId = String(foundOwnerId);
    } else {
      const { data: buyerEligible, error: buyerErr } = await adminClient.rpc(
        'check_buyer_otp_eligibility',
        { p_email: cleanEmail }
      );
      if (buyerErr) return jsonResponse({ error: 'Unable to verify code right now.' }, 503, headers);
      if (!buyerEligible) {
        return jsonResponse({ error: 'Invalid or expired verification code.' }, 401, headers);
      }
    }

    const publicClient = createClient(supabaseUrl, publishableKey);
    const { data: verifyData, error: verifyErr } = await publicClient.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'email',
    });

    if (
      verifyErr ||
      !verifyData?.user ||
      !verifyData?.session?.access_token ||
      !verifyData?.session?.refresh_token
    ) {
      return jsonResponse({ error: 'Invalid or expired verification code.' }, 401, headers);
    }

    const verifiedUserId = String(verifyData.user.id || '').trim();
    const verifiedEmail = String(verifyData.user.email || '').trim().toLowerCase();
    const tokenClaims = extractJwtClaimsFromSupabaseToken(verifyData.session.access_token);
    const tokenSub = String(tokenClaims?.sub || '').trim();
    const sessionId = String(tokenClaims?.session_id || '').trim();

    if (
      !UUID_REGEX.test(verifiedUserId) ||
      !verifiedEmail ||
      verifiedEmail !== cleanEmail ||
      tokenSub !== verifiedUserId ||
      !UUID_REGEX.test(sessionId) ||
      (portal === 'admin' && verifiedUserId !== expectedAdminId)
    ) {
      return jsonResponse({ error: 'Could not finalize verification. Please try again.' }, 500, headers);
    }

    const { error: challengeErr } = await adminClient.rpc(
      'record_verified_portal_otp_challenge',
      {
        p_user_id: verifiedUserId,
        p_portal: portal,
        p_session_id: sessionId,
        p_owner_id: ownerId,
        p_ttl_seconds: 120,
      }
    );

    if (challengeErr) {
      console.error(
        JSON.stringify({ requestId, code: challengeErr.code || 'CHALLENGE_RECORD_ERR' })
      );
      return jsonResponse({ error: 'Could not finalize verification. Please try again.' }, 500, headers);
    }

    return jsonResponse(
      {
        session: {
          access_token: verifyData.session.access_token,
          refresh_token: verifyData.session.refresh_token,
        },
      },
      200,
      headers
    );
  } catch {
    console.error(JSON.stringify({ requestId, code: 'UNHANDLED_VERIFY_EDGE_ERR' }));
    return jsonResponse({ error: 'Unable to process verification request.' }, 500, headers);
  }
});
