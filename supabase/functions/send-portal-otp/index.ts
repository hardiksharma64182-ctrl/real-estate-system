// Supabase Edge Function: send-portal-otp
// Deploy with: supabase functions deploy send-portal-otp --no-verify-jwt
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

const MAX_BODY_BYTES = 2048;
const MIN_PEPPER_LENGTH = 32;
const VALID_PORTALS = new Set(['admin', 'owner', 'customer']);

const GENERIC_SUCCESS = {
  success: true,
  message:
    'If this email is eligible for this portal, a 6-digit verification code has been sent.',
};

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

function sanitizeLogText(value: unknown): string {
  const raw = typeof value === 'string' ? value : value == null ? '' : String(value);
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[redacted-jwt]')
    .replace(/\b(?:sb_(?:publishable|secret)|sbp)_[A-Za-z0-9_-]+/g, '[redacted-key]')
    .replace(
      /\b(api[-_]?key|access[-_]?token|refresh[-_]?token|token|secret|password|authorization)\s*[:=]\s*[^\s,;]+/gi,
      '$1=[redacted]'
    )
    .slice(0, 300);
}

function formatErrorLog(
  requestId: string,
  err: unknown,
  fallbackCode: string,
  portal?: string
): string {
  const errObj = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const code =
    typeof errObj?.code === 'string' && errObj.code.trim() ? errObj.code.trim() : fallbackCode;
  const name =
    err instanceof Error
      ? err.name
      : typeof errObj?.name === 'string' && errObj.name.trim()
        ? errObj.name.trim()
        : 'UnknownError';
  const status = typeof errObj?.status === 'number' ? errObj.status : null;
  const message = sanitizeLogText(err instanceof Error ? err.message : errObj?.message ?? err);
  return JSON.stringify({ requestId, ...(portal ? { portal } : {}), code, name, status, message });
}

Deno.serve(async (req) => {
  const requestId = crypto.randomUUID();
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const isHosted =
    Boolean(Deno.env.get('DENO_DEPLOYMENT_ID')) || !isLocalSupabaseUrl(supabaseUrl);
  const { headers, originAllowed } = buildHeaders(req, isHosted);

  if (!originAllowed) {
    return new Response(JSON.stringify({ error: 'Origin not allowed.' }), { status: 403, headers });
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), { status: 405, headers });
  }

  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    return new Response(JSON.stringify({ error: 'Content-Type must be application/json.' }), {
      status: 415,
      headers,
    });
  }

  if (Number(req.headers.get('content-length') || '0') > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ error: 'Request payload too large.' }), {
      status: 413,
      headers,
    });
  }

  try {
    const rawBody = await readBodyWithLimit(req, MAX_BODY_BYTES);
    if (rawBody === null) {
      return new Response(JSON.stringify({ error: 'Request payload too large.' }), {
        status: 413,
        headers,
      });
    }

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), {
        status: 400,
        headers,
      });
    }

    const portal = String(parsed?.portal || '').trim().toLowerCase();
    const cleanEmail = String(parsed?.email || '').trim().toLowerCase();
    if (!VALID_PORTALS.has(portal)) {
      return new Response(JSON.stringify({ error: 'Invalid authentication portal.' }), {
        status: 400,
        headers,
      });
    }
    if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return new Response(JSON.stringify({ error: 'Please provide a valid email address.' }), {
        status: 400,
        headers,
      });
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
      console.error(JSON.stringify({ requestId, code: 'MISSING_OR_WEAK_SERVER_ENV' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }

    const rawCfIp = req.headers.get('cf-connecting-ip')?.trim() || '';
    const hasValidCfIp = isValidIpAddress(rawCfIp);
    if (isHosted && !hasValidCfIp) {
      console.error(JSON.stringify({ requestId, code: 'MISSING_OR_INVALID_CLIENT_IP' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }

    const trustedIp = hasValidCfIp ? rawCfIp : 'local-dev-ip';
    const ipHash = await hmacSha256Hex(hashPepper, `portal-otp:send:${portal}:ip`, trustedIp);
    const adminClient = createClient(supabaseUrl, secretKey);

    const { data: ipAllowed, error: ipErr } = await adminClient.rpc(
      'check_and_record_portal_otp_rate_limit',
      { p_bucket_key: `send:${portal}:ip:${ipHash}`, p_max_requests: 10, p_window_seconds: 60 }
    );
    if (ipErr) {
      console.error(JSON.stringify({ requestId, portal, code: ipErr.code || 'IP_RATE_LIMIT_ERR' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }
    if (!ipAllowed) {
      console.warn(JSON.stringify({ requestId, portal, code: 'IP_RATE_LIMITED' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }

    let isEligible = false;
    let lookupErr: unknown = null;
    if (portal === 'admin') {
      const { data: adminId, error } = await adminClient.rpc('find_unique_admin_by_email', {
        p_email: cleanEmail,
      });
      lookupErr = error;
      isEligible = !error && Boolean(adminId);
    } else if (portal === 'owner') {
      const { data: ownerId, error } = await adminClient.rpc('find_unique_owner_by_email', {
        p_email: cleanEmail,
      });
      lookupErr = error;
      isEligible = !error && Boolean(ownerId);
    } else {
      const { data: buyerEligible, error } = await adminClient.rpc('check_buyer_otp_eligibility', {
        p_email: cleanEmail,
      });
      lookupErr = error;
      isEligible = !error && Boolean(buyerEligible);
    }

    if (lookupErr) {
      console.error(JSON.stringify({ requestId, portal, code: 'PORTAL_ELIGIBILITY_LOOKUP_ERR' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }

    if (!isEligible) {
      console.warn(JSON.stringify({ requestId, portal, code: 'PORTAL_INELIGIBLE' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }

    const emailHash = await hmacSha256Hex(
      hashPepper,
      `portal-otp:send:${portal}:email`,
      cleanEmail
    );
    const { data: emailAllowed, error: emailErr } = await adminClient.rpc(
      'check_and_record_portal_otp_rate_limit',
      { p_bucket_key: `send:${portal}:email:${emailHash}`, p_max_requests: 1, p_window_seconds: 60 }
    );
    if (emailErr) {
      console.error(
        JSON.stringify({ requestId, portal, code: emailErr.code || 'EMAIL_COOLDOWN_ERR' })
      );
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }
    if (!emailAllowed) {
      console.warn(JSON.stringify({ requestId, portal, code: 'EMAIL_COOLDOWN_ACTIVE' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
    }

    const publicClient = createClient(supabaseUrl, publishableKey);
    const regMeta =
      portal === 'customer' && parsed?.metadata && typeof parsed.metadata === 'object'
        ? {
            name: String((parsed.metadata as Record<string, unknown>).name || '').slice(0, 120),
            phone: String((parsed.metadata as Record<string, unknown>).phone || '').slice(0, 40),
            address: String((parsed.metadata as Record<string, unknown>).address || '').slice(0, 200),
            budget_range: String(
              (parsed.metadata as Record<string, unknown>).budget_range || '$1M - $3M'
            ).slice(0, 40),
          }
        : undefined;

    const { error: otpErr } = await publicClient.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        shouldCreateUser: portal !== 'admin',
        ...(regMeta ? { data: regMeta } : {}),
      },
    });
    if (otpErr) {
      console.error(formatErrorLog(requestId, otpErr, 'OTP_DISPATCH_ERR', portal));
    }

    return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
  } catch (err) {
    console.error(formatErrorLog(requestId, err, 'UNHANDLED_EDGE_ERR'));
    return new Response(JSON.stringify(GENERIC_SUCCESS), { status: 200, headers });
  }
});
