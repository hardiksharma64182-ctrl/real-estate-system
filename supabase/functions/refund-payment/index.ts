// Supabase Edge Function: refund-payment
// Strictly Admin-only workflow to issue a verified Razorpay refund and update ledger via atomic RPC.

import {
  authenticateRequest,
  buildCorsHeaders,
  getRazorpayCredentials,
  getSupabaseClients,
  jsonResponse,
  parseJsonBodyWithLimit,
  razorpayBasicAuthHeader,
} from '../_shared/razorpay.ts';

const MAX_BODY_BYTES = 2048;

Deno.serve(async (req) => {
  const { headers, originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return jsonResponse({ error: 'Origin not allowed.' }, 403, headers);
  }
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, headers);
  }

  try {
    const parsedBody = await parseJsonBodyWithLimit(req, MAX_BODY_BYTES);
    if (!parsedBody.ok) {
      return jsonResponse({ error: parsedBody.error }, parsedBody.status, headers);
    }

    const { authClient, serviceClient } = getSupabaseClients();
    const caller = await authenticateRequest(req, authClient, serviceClient);
    if (!caller) {
      return jsonResponse({ error: 'Authentication required.' }, 401, headers);
    }

    if (caller.profile.role !== 'admin') {
      return jsonResponse({ error: 'Only Administrators may process payment refunds.' }, 403, headers);
    }

    const body = parsedBody.data;
    const paymentId = String(body?.paymentId || '').trim();
    const reason = String(body?.reason || 'Refund initiated by Administrator').trim().slice(0, 500);

    if (!paymentId) {
      return jsonResponse({ error: 'paymentId is required.' }, 400, headers);
    }

    const { data: paymentRow, error: findErr } = await serviceClient
      .from('payments')
      .select('*')
      .eq('id', paymentId)
      .maybeSingle();

    if (findErr || !paymentRow) {
      return jsonResponse({ error: 'Payment record not found.' }, 404, headers);
    }

    if (['Refunded', 'Refund_Pending'].includes(paymentRow.status)) {
      return jsonResponse({ error: 'A refund has already been recorded for this payment.' }, 409, headers);
    }

    if (!['Verified', 'Completed', 'Captured', 'Refund_Required'].includes(paymentRow.status)) {
      return jsonResponse(
        {
          error: `Only verified, captured, or conflict (Refund_Required) payments can be refunded (current status: ${paymentRow.status}).`,
        },
        400,
        headers
      );
    }

    if (!paymentRow.gateway_payment_id) {
      return jsonResponse(
        {
          error:
            'Missing gateway_payment_id; cannot issue a Razorpay refund without a verified payment reference.',
        },
        400,
        headers
      );
    }

    const { keyId, keySecret } = getRazorpayCredentials();
    const refundPaise = Number(paymentRow.amount_paise) || Math.round(Number(paymentRow.amount) * 100);
    if (!Number.isInteger(refundPaise) || refundPaise <= 0) {
      return jsonResponse(
        { error: 'Invalid stored payment amount; cannot process Razorpay refund.' },
        400,
        headers
      );
    }

    const rzpRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentRow.gateway_payment_id)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: razorpayBasicAuthHeader(keyId, keySecret),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: refundPaise,
          notes: {
            luxe_payment_id: paymentRow.id,
            reason: reason.slice(0, 200),
            refunded_by: caller.user.id,
          },
        }),
        signal: AbortSignal.timeout(15000),
      }
    );

    const refundData = await rzpRes.json().catch(() => ({}));
    if (!rzpRes.ok || !refundData?.id) {
      console.error('Razorpay refund error:', refundData);
      return jsonResponse(
        { error: refundData?.error?.description || 'Razorpay refund API rejected this request.' },
        502,
        headers
      );
    }

    const { data: rpcRes, error: rpcErr } = await serviceClient.rpc('record_razorpay_refund', {
      p_payment_id: paymentRow.id,
      p_refund_id: refundData.id,
      p_refund_amount: Number(paymentRow.amount),
      p_refund_reason: reason,
      p_refunded_by: caller.user.id,
      p_is_processed: refundData.status === 'processed',
      p_webhook_event_id: null,
    });

    if (rpcErr) {
      return jsonResponse(
        { error: 'Refund issued on Razorpay, but local atomic ledger update failed.' },
        500,
        headers
      );
    }

    return jsonResponse(
      {
        refunded: true,
        status: rpcRes?.status || 'Refunded',
        refundId: refundData.id,
      },
      200,
      headers
    );
  } catch (err) {
    console.error('refund-payment error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal refund processing error.' },
      500,
      headers
    );
  }
});
