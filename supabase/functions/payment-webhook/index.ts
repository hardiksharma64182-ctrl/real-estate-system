// Supabase Edge Function: payment-webhook
// Server-to-server Razorpay webhook listener (--no-verify-jwt).
// Validates X-Razorpay-Signature over raw body bytes, deduplicates via
// public.payment_webhook_events, invokes atomic DB RPCs, and triggers
// controlled refunds whenever a late concurrent payment conflict is detected.

import {
  getRazorpayCredentials,
  getSupabaseClients,
  hmacSha256Hex,
  issueControlledConflictRefund,
  jsonResponse,
  timingSafeEqualHex,
} from '../_shared/razorpay.ts';

const MAX_WEBHOOK_BYTES = 262144; // 256 KB

Deno.serve(async (req) => {
  const headers = { 'Content-Type': 'application/json' };
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, headers);
  }
  if (Number(req.headers.get('content-length') || '0') > MAX_WEBHOOK_BYTES) {
    return jsonResponse({ error: 'Webhook payload too large.' }, 413, headers);
  }

  try {
    const rawBody = await req.text();
    if (!rawBody || new TextEncoder().encode(rawBody).length > MAX_WEBHOOK_BYTES) {
      return jsonResponse({ error: 'Missing or oversized webhook body.' }, 400, headers);
    }

    const signature = (req.headers.get('x-razorpay-signature') || '').trim();
    if (!signature) {
      return jsonResponse({ error: 'Missing webhook signature header.' }, 400, headers);
    }

    const { webhookSecret, keyId, keySecret } = getRazorpayCredentials({ requireWebhookSecret: true });
    const expectedSignature = await hmacSha256Hex(webhookSecret, rawBody);

    if (!timingSafeEqualHex(expectedSignature, signature)) {
      return jsonResponse({ error: 'Invalid webhook signature.' }, 401, headers);
    }

    let eventPayload: Record<string, unknown>;
    try {
      eventPayload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: 'Malformed JSON webhook payload.' }, 400, headers);
    }

    const eventName = String(eventPayload?.event || '').trim();
    const payloadObj = (eventPayload?.payload as Record<string, unknown> | undefined) || {};
    const paymentEntity = ((payloadObj?.payment as Record<string, unknown> | undefined)?.entity ||
      null) as Record<string, unknown> | null;
    const orderEntity = ((payloadObj?.order as Record<string, unknown> | undefined)?.entity ||
      null) as Record<string, unknown> | null;
    const refundEntity = ((payloadObj?.refund as Record<string, unknown> | undefined)?.entity ||
      null) as Record<string, unknown> | null;

    const orderId = String(paymentEntity?.order_id || orderEntity?.id || '').trim();
    const paymentId = String(paymentEntity?.id || refundEntity?.payment_id || '').trim();
    const headerEventId = (req.headers.get('x-razorpay-event-id') || '').trim();
    const syntheticEventId = `${eventName}:${paymentId || orderId}:${refundEntity?.id || eventPayload?.created_at || '0'}`;
    const dedupEventId = headerEventId || syntheticEventId;

    const { serviceClient } = getSupabaseClients();

    const { data: insertedEvent, error: dedupErr } = await serviceClient
      .from('payment_webhook_events')
      .upsert(
        [
          {
            event_id: dedupEventId,
            event_type: eventName || 'unknown',
            gateway_order_id: orderId || null,
            gateway_payment_id: paymentId || null,
          },
        ],
        { onConflict: 'event_id', ignoreDuplicates: true }
      )
      .select('event_id');

    if (dedupErr) {
      console.error('Webhook deduplication log error:', dedupErr);
      return jsonResponse({ error: 'Webhook event tracking failed.' }, 500, headers);
    }

    if (!Array.isArray(insertedEvent) || insertedEvent.length === 0) {
      return jsonResponse({ received: true, duplicate: true }, 200, headers);
    }

    const releaseDedupLockOnError = async () => {
      await serviceClient
        .from('payment_webhook_events')
        .delete()
        .eq('event_id', dedupEventId);
    };

    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      if (!orderId || !paymentId) {
        return jsonResponse({ received: true, ignored: 'Missing order_id or payment_id' }, 200, headers);
      }

      if (paymentEntity?.status && String(paymentEntity.status).toLowerCase() !== 'captured') {
        return jsonResponse(
          { received: true, ignored: `Payment status is ${String(paymentEntity.status)}` },
          200,
          headers
        );
      }

      const { data: row, error: rowErr } = await serviceClient
        .from('payments')
        .select('id, amount, amount_paise, currency')
        .eq('gateway_order_id', orderId)
        .maybeSingle();

      if (rowErr) {
        await releaseDedupLockOnError();
        return jsonResponse({ error: 'Failed looking up payment order.' }, 500, headers);
      }

      if (!row) {
        return jsonResponse({ received: true, ignored: 'Order not tracked in Luxe Estate' }, 200, headers);
      }

      const reportedAmountPaise = paymentEntity?.amount ?? orderEntity?.amount_paid;
      const reportedCurrency = paymentEntity?.currency ?? orderEntity?.currency;
      if (
        reportedAmountPaise !== undefined &&
        (String(reportedCurrency || '').toUpperCase() !== 'INR' ||
          Number(reportedAmountPaise) !== Number(row.amount_paise))
      ) {
        return jsonResponse({ error: 'Amount/currency mismatch on webhook.' }, 400, headers);
      }

      const methodLabel = paymentEntity?.method
        ? `Razorpay (${String(paymentEntity.method).toUpperCase()})`
        : 'Razorpay';

      const { data: rpcRes, error: rpcErr } = await serviceClient.rpc(
        'finalize_verified_razorpay_payment',
        {
          p_order_id: orderId,
          p_payment_id: paymentId,
          p_signature: null,
          p_method_label: methodLabel,
          p_metadata: {
            webhook_event: eventName,
            razorpay_method: paymentEntity?.method || null,
          },
          p_webhook_event_id: dedupEventId,
        }
      );

      if (rpcErr) {
        console.error('Webhook finalize RPC error:', rpcErr);
        await releaseDedupLockOnError();
        return jsonResponse({ error: 'Failed saving verified webhook state.' }, 500, headers);
      }

      // If webhook revealed a second payment arrived after property secured by buyer #1, initiate refund
      if (rpcRes?.conflict && rpcRes?.requiresRefund && keyId && keySecret) {
        const refundOutcome = await issueControlledConflictRefund({
          serviceClient,
          keyId,
          keySecret,
          paymentRecordId: String(rpcRes.paymentId || row.id),
          gatewayPaymentId: String(rpcRes.gatewayPaymentId || paymentId),
          amountPaise: Number(rpcRes.amountPaise || row.amount_paise),
          amountInr: Number(rpcRes.amount || row.amount),
          reason: `Automatic webhook conflict refund: ${rpcRes.message || 'Property secured concurrently.'}`,
          webhookEventId: dedupEventId,
        });
        return jsonResponse(
          { received: true, event: eventName, conflict: true, refundOutcome },
          200,
          headers
        );
      }

      return jsonResponse({ received: true, event: eventName, result: rpcRes }, 200, headers);
    }

    if (eventName === 'payment.failed') {
      if (!orderId) return jsonResponse({ received: true }, 200, headers);
      const failMsg = String(
        paymentEntity?.error_description || 'Razorpay reported payment failure.'
      ).slice(0, 500);

      const { error: failErr } = await serviceClient.rpc('mark_razorpay_payment_failed', {
        p_order_id: orderId,
        p_payment_id: paymentId || null,
        p_failure_reason: failMsg,
        p_notify_buyer: true,
        p_webhook_event_id: dedupEventId,
      });

      if (failErr) {
        console.error('Webhook mark_razorpay_payment_failed RPC error:', failErr);
        await releaseDedupLockOnError();
        return jsonResponse({ error: 'Failed recording webhook payment failure.' }, 500, headers);
      }

      return jsonResponse({ received: true, event: eventName }, 200, headers);
    }

    if (eventName === 'refund.processed' || eventName === 'refund.created') {
      const targetPayId = String(refundEntity?.payment_id || '').trim();
      const refundId = String(refundEntity?.id || '').trim();
      if (!targetPayId) return jsonResponse({ received: true }, 200, headers);

      const refundAmountInr = refundEntity?.amount ? Number(refundEntity.amount) / 100 : null;

      const { error: refErr } = await serviceClient.rpc('record_razorpay_refund', {
        p_payment_id: targetPayId,
        p_refund_id: refundId,
        p_refund_amount: refundAmountInr,
        p_refund_reason: null,
        p_refunded_by: null,
        p_is_processed: eventName === 'refund.processed',
        p_webhook_event_id: dedupEventId,
      });

      if (refErr) {
        console.error('Webhook record_razorpay_refund RPC error:', refErr);
        await releaseDedupLockOnError();
        return jsonResponse({ error: 'Failed recording webhook refund state.' }, 500, headers);
      }

      return jsonResponse({ received: true, event: eventName }, 200, headers);
    }

    return jsonResponse({ received: true, event: eventName || 'unhandled' }, 200, headers);
  } catch (err) {
    console.error('payment-webhook error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Webhook processing failed.' },
      500,
      headers
    );
  }
});
