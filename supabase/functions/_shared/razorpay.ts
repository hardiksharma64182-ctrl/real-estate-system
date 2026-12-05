// Shared helpers for LUXE ESTATE Razorpay Test Mode Edge Functions
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const DEFAULT_ALLOWED_ORIGINS = [
  'https://real-estate-system-nine.vercel.app',
  'https://real-estate-system-kmp7y3www-asaas2.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

export function getFirstKey(raw: string | undefined): string {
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

export function buildCorsHeaders(req: Request): { headers: Record<string, string>; originAllowed: boolean } {
  const origin = req.headers.get('origin')?.trim() || '';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
  const originAllowed = !origin || allowed.has(origin);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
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

export function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

export async function parseJsonBodyWithLimit(
  req: Request,
  maxBytes: number
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const declaredLen = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload too large.' };
  }
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload too large.' };
  }
  if (!raw.trim()) {
    return { ok: true, data: {} };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'JSON object payload is required.' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

export function getSupabaseClients() {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
  const anonKey =
    getFirstKey(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')) ||
    getFirstKey(Deno.env.get('SUPABASE_ANON_KEY'));
  const serviceRoleKey =
    getFirstKey(Deno.env.get('SUPABASE_SECRET_KEYS')) ||
    getFirstKey(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    throw new Error('Supabase server environment variables are missing.');
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return { supabaseUrl, anonKey, serviceRoleKey, serviceClient, authClient };
}

export function getRazorpayCredentials(options: { requireWebhookSecret?: boolean } = {}) {
  const keyId = (Deno.env.get('RAZORPAY_KEY_ID') || '').trim();
  const keySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') || '').trim();
  const webhookSecret = (Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || '').trim();
  const allowLive = (Deno.env.get('ALLOW_LIVE_PAYMENTS') || '').trim().toLowerCase() === 'true';

  if (options.requireWebhookSecret) {
    if (!webhookSecret) {
      throw new Error('RAZORPAY_WEBHOOK_SECRET is not configured in Supabase secrets.');
    }
    const testKeyId = !allowLive && !keyId.startsWith('rzp_test_') ? '' : keyId;
    const testKeySecret = testKeyId ? keySecret : '';
    return {
      keyId: testKeyId,
      keySecret: testKeySecret,
      webhookSecret,
      environment: keyId.startsWith('rzp_live_') ? ('live' as const) : ('test' as const),
    };
  }

  if (!keyId || !keySecret) {
    throw new Error('Razorpay server secrets (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.');
  }

  if (!allowLive && !keyId.startsWith('rzp_test_')) {
    throw new Error('Only Razorpay Test Mode keys (rzp_test_*) are permitted right now.');
  }

  return {
    keyId,
    keySecret,
    webhookSecret,
    environment: keyId.startsWith('rzp_live_') ? ('live' as const) : ('test' as const),
  };
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(payload));
  return Array.from(new Uint8Array(signatureBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (!normA || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyRazorpayOrderSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
): Promise<boolean> {
  const expected = await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`);
  return timingSafeEqualHex(expected, signature);
}

export interface AuthenticatedCaller {
  user: { id: string; email?: string };
  profile: {
    id: string;
    email: string;
    name: string | null;
    phone: string | null;
    role: string;
    owner_id: string | null;
  };
}

export async function authenticateRequest(
  req: Request,
  authClient: SupabaseClient,
  serviceClient: SupabaseClient
): Promise<AuthenticatedCaller | null> {
  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const { data: userData, error: userErr } = await authClient.auth.getUser(token);
  if (userErr || !userData?.user?.id) {
    return null;
  }

  const { data: profile, error: profErr } = await serviceClient
    .from('profiles')
    .select('id, email, name, phone, role, owner_id')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr || !profile) {
    return null;
  }

  return {
    user: { id: userData.user.id, email: userData.user.email },
    profile,
  };
}

export function razorpayBasicAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${btoa(`${keyId}:${keySecret}`)}`;
}

export async function issueControlledConflictRefund({
  serviceClient,
  keyId,
  keySecret,
  paymentRecordId,
  gatewayPaymentId,
  amountPaise,
  amountInr,
  reason,
  webhookEventId = null,
}: {
  serviceClient: SupabaseClient;
  keyId: string;
  keySecret: string;
  paymentRecordId: string;
  gatewayPaymentId: string;
  amountPaise: number;
  amountInr: number;
  reason: string;
  webhookEventId?: string | null;
}): Promise<{ refundInitiated: boolean; refundId?: string; status?: string; error?: string }> {
  try {
    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(gatewayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: razorpayBasicAuthHeader(keyId, keySecret),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          notes: {
            luxe_payment_id: paymentRecordId,
            conflict_refund: 'true',
            reason: reason.slice(0, 200),
          },
        }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.id) {
      return {
        refundInitiated: false,
        status: 'Refund_Required',
        error: data?.error?.description || 'Razorpay conflict refund API call failed; retained as Refund_Required for Admin action.',
      };
    }

    const { data: rpcRes, error: rpcErr } = await serviceClient.rpc('record_razorpay_refund', {
      p_payment_id: paymentRecordId,
      p_refund_id: data.id,
      p_refund_amount: amountInr,
      p_refund_reason: reason,
      p_refunded_by: null,
      p_is_processed: data.status === 'processed',
      p_webhook_event_id: webhookEventId,
    });

    if (rpcErr) {
      console.error('record_razorpay_refund conflict sync error:', rpcErr);
      return {
        refundInitiated: true,
        refundId: data.id,
        status: data.status === 'processed' ? 'Refunded' : 'Refund_Pending',
        error: `Refund ${data.id} initiated at Razorpay, but local ledger sync failed: ${rpcErr.message}`,
      };
    }

    return {
      refundInitiated: true,
      refundId: data.id,
      status: rpcRes?.status || 'Refund_Pending',
    };
  } catch (err) {
    return {
      refundInitiated: false,
      status: 'Refund_Required',
      error: err instanceof Error ? err.message : 'Conflict refund request failed.',
    };
  }
}
