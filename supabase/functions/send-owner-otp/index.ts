// Supabase Edge Function: send-owner-otp
// Deploy with: supabase functions deploy send-owner-otp --no-verify-jwt
// Required server secrets (never expose in frontend):
//   SUPABASE_URL
//   SUPABASE_PUBLISHABLE_KEYS (or SUPABASE_ANON_KEY fallback)
//   SUPABASE_SECRET_KEYS (or SUPABASE_SERVICE_ROLE_KEY fallback)
//   OTP_HASH_PEPPER (dedicated HMAC-SHA-256 secret pepper)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_BODY_BYTES = 1024;

const GENERIC_SUCCESS = {
  success: true,
  message:
    'If this email is registered as a Property Owner, a 6-digit verification code has been sent.',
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

async function hmacSha256Hex(pepper: string, domain: string, value: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pepper),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${domain}:${value}`)
  );
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readBodyWithLimit(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

Deno.serve(async (req) => {
  const requestId = crypto.randomUUID();

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const contentType = req.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return new Response(JSON.stringify({ error: 'Content-Type must be application/json.' }), {
      status: 415,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const declaredLength = Number(req.headers.get('content-length') || '0');
  if (declaredLength > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ error: 'Request payload too large.' }), {
      status: 413,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const rawBody = await readBodyWithLimit(req, MAX_BODY_BYTES);
    if (rawBody === null) {
      return new Response(JSON.stringify({ error: 'Request payload too large.' }), {
        status: 413,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const cleanEmail = String(parsed?.email || '').trim().toLowerCase();
    if (
      !cleanEmail ||
      cleanEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
      return new Response(JSON.stringify({ error: 'Please provide a valid email address.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const secretKey =
      getFirstKey(Deno.env.get('SUPABASE_SECRET_KEYS')) ||
      getFirstKey(Deno.env.get('SUPABASE_SECRET_KEY')) ||
      getFirstKey(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
    const publishableKey =
      getFirstKey(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')) ||
      getFirstKey(Deno.env.get('SUPABASE_PUBLISHABLE_KEY')) ||
      getFirstKey(Deno.env.get('SUPABASE_ANON_KEY'));
    const hashPepper = Deno.env.get('OTP_HASH_PEPPER')?.trim() || secretKey;

    if (!supabaseUrl || !secretKey || !publishableKey || !hashPepper) {
      console.error(JSON.stringify({ requestId, code: 'MISSING_SERVER_ENV' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Supabase Edge Functions sit behind Cloudflare; cf-connecting-ip is set by Cloudflare edge.
    // Never trust multi-hop x-forwarded-for chains. Fall back to 'unverified-ip' if absent.
    const rawCfIp = req.headers.get('cf-connecting-ip')?.trim() || '';
    const trustedIp =
      rawCfIp && rawCfIp.length <= 64 && /^[0-9a-fA-F:.]+$/.test(rawCfIp)
        ? rawCfIp
        : 'unverified-ip';

    const ipHash = await hmacSha256Hex(hashPepper, 'owner-otp:ip', trustedIp);
    const adminClient = createClient(supabaseUrl, secretKey);

    // Step 1: Apply IP-level rate limiting BEFORE Owner lookup
    const { data: ipAllowed, error: ipRateErr } = await adminClient.rpc(
      'check_and_record_owner_otp_ip_rate_limit',
      { p_ip_hash: ipHash }
    );

    if (ipRateErr) {
      console.error(JSON.stringify({ requestId, code: ipRateErr.code || 'IP_RATE_LIMIT_ERR' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!ipAllowed) {
      console.warn(JSON.stringify({ requestId, code: 'IP_RATE_LIMITED' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Step 2: Exact normalized lower(trim(email)) Owner lookup
    const { data: ownerId, error: ownerErr } = await adminClient.rpc(
      'find_unique_owner_by_email',
      { p_email: cleanEmail }
    );

    if (ownerErr) {
      console.error(JSON.stringify({ requestId, code: ownerErr.code || 'OWNER_LOOKUP_ERR' }));
      return new Response(JSON.stringify(GENERIC_SUCCESS), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Step 3: Apply email-level cooldown ONLY after confirming a unique registered Owner
    if (ownerId) {
      const emailHash = await hmacSha256Hex(hashPepper, 'owner-otp:email', cleanEmail);
      const { data: emailAllowed, error: emailRateErr } = await adminClient.rpc(
        'check_and_record_owner_otp_email_cooldown',
        { p_email_hash: emailHash }
      );

      if (emailRateErr) {
        console.error(
          JSON.stringify({ requestId, code: emailRateErr.code || 'EMAIL_COOLDOWN_ERR' })
        );
        return new Response(JSON.stringify(GENERIC_SUCCESS), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!emailAllowed) {
        console.warn(JSON.stringify({ requestId, code: 'EMAIL_COOLDOWN_ACTIVE' }));
        return new Response(JSON.stringify(GENERIC_SUCCESS), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const publicClient = createClient(supabaseUrl, publishableKey);
      const { error: otpErr } = await publicClient.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: true },
      });

      if (otpErr) {
        console.error(
          JSON.stringify({
            requestId,
            code: otpErr.code || `OTP_DISPATCH_${otpErr.status || 'ERR'}`,
          })
        );
      }
    }

    // Identical generic 200 response for registered Owner, unregistered email, OTP failure, or rate limit
    return new Response(JSON.stringify(GENERIC_SUCCESS), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    console.error(JSON.stringify({ requestId, code: 'UNHANDLED_EDGE_ERR' }));
    return new Response(JSON.stringify(GENERIC_SUCCESS), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
