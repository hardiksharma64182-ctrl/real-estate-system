// Supabase Edge Function: verify-payment
// Validates Buyer JWT, verifies Razorpay HMAC-SHA256 signature, reconciles amount/currency/status
// via Razorpay Payments API, and transitions payment via atomic DB RPC.
// If a concurrent second payment arrives after property exclusivity was lost, it records
// conflict_detected = true (status = 'Refund_Required') and immediately triggers a controlled
// refund workflow — NEVER silently discarding the payment.

import {
  authenticateRequest,
  buildCorsHeaders,
  getRazorpayCredentials,
  getSupabaseClients,
  issueControlledConflictRefund,
  jsonResponse,
  parseJsonBodyWithLimit,
  razorpayBasicAuthHeader,
  verifyRazorpayOrderSignature,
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

    if (caller.profile.role !== 'customer') {
      return jsonResponse({ error: 'Only Buyers can verify buyer checkout payments.' }, 403, headers);
    }

    const body = parsedBody.data;
    const action = String(body?.action || 'verify').trim().toLowerCase();
    const orderId = String(body?.razorpay_order_id || '').trim();
    const paymentId = String(body?.razorpay_payment_id || '').trim();
    const signature = String(body?.razorpay_signature || '').trim();
    const failureReason = String(
      body?.failure_reason || 'Payment failed or was cancelled at checkout.'
    ).trim().slice(0, 500);

    if (!orderId || orderId.length > 80) {
      return jsonResponse({ error: 'A valid razorpay_order_id is required.' }, 400, headers);
    }

    const { data: paymentRow, error: lookupErr } = await serviceClient
      .from('payments')
      .select('*')
      .eq('gateway_order_id', orderId)
      .eq('user_id', caller.user.id)
      .maybeSingle();

    if (lookupErr || !paymentRow) {
      return jsonResponse(
        { error: 'Matching payment order was not found for your account.' },
        404,
        headers
      );
    }

    if (['Verified', 'Completed', 'Refunded', 'Refund_Pending', 'Refund_Required'].includes(paymentRow.status)) {
      const isConflict = paymentRow.status === 'Refund_Required' || Boolean(paymentRow.conflict_detected);
      return jsonResponse(
        {
          verified: ['Verified', 'Completed'].includes(paymentRow.status),
          alreadyProcessed: true,
          conflict: isConflict,
          requiresRefund: paymentRow.status === 'Refund_Required',
          refundId: paymentRow.refund_id || null,
          status: paymentRow.status,
          transactionId: paymentRow.gateway_payment_id || paymentRow.transaction_id,
          payment: paymentRow,
          ...(paymentRow.status === 'Refund_Required'
            ? {
                error:
                  paymentRow.conflict_reason ||
                  'Another buyer secured this property first. Your payment is queued for controlled refund.',
              }
            : {}),
        },
        paymentRow.status === 'Refund_Required' ? 409 : 200,
        headers
      );
    }

    if (action === 'mark_failed' || action === 'dismissed') {
      const reasonText =
        action === 'dismissed'
          ? 'Checkout closed by buyer before payment completion.'
          : failureReason;

      const { data: failRes } = await serviceClient.rpc('mark_razorpay_payment_failed', {
        p_order_id: orderId,
        p_payment_id: paymentId || null,
        p_failure_reason: reasonText,
        p_notify_buyer: action === 'mark_failed',
        p_webhook_event_id: null,
      });

      return jsonResponse(
        { verified: false, status: failRes?.status || 'Failed', reason: reasonText },
        200,
        headers
      );
    }

    if (!paymentId || !signature) {
      return jsonResponse(
        { error: 'razorpay_payment_id and razorpay_signature are required for verification.' },
        400,
        headers
      );
    }

    const { keyId, keySecret } = getRazorpayCredentials();

    // 1. Cryptographic HMAC-SHA256 signature verification
    const signatureValid = await verifyRazorpayOrderSignature(orderId, paymentId, signature, keySecret);
    if (!signatureValid) {
      await serviceClient.rpc('mark_razorpay_payment_failed', {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_failure_reason: 'Cryptographic Razorpay signature verification failed.',
        p_notify_buyer: true,
        p_webhook_event_id: null,
      });

      return jsonResponse({ error: 'Invalid payment signature. Transaction rejected.' }, 403, headers);
    }

    // 2. Reconcile directly with Razorpay Payments API
    const rzpPayRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: razorpayBasicAuthHeader(keyId, keySecret),
        },
        signal: AbortSignal.timeout(15000),
      }
    );
    const rzpPayment = await rzpPayRes.json().catch(() => ({}));
    if (!rzpPayRes.ok || !rzpPayment?.id) {
      return jsonResponse(
        { error: 'Unable to confirm transaction status with Razorpay server.' },
        502,
        headers
      );
    }

    if (
      rzpPayment.order_id !== orderId ||
      String(rzpPayment.currency || '').toUpperCase() !== 'INR' ||
      Number(rzpPayment.amount) !== Number(paymentRow.amount_paise)
    ) {
      await serviceClient.rpc('mark_razorpay_payment_failed', {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_failure_reason: 'Payment amount, currency, or order reference mismatch.',
        p_notify_buyer: true,
        p_webhook_event_id: null,
      });

      return jsonResponse(
        { error: 'Payment integrity check failed: amount or order mismatch.' },
        400,
        headers
      );
    }

    // Handle edge case where buyer completed checkout right after reservation Expired/Failed
    if (['Failed', 'Expired'].includes(paymentRow.status)) {
      const rzpState = String(rzpPayment.status || '').toLowerCase();
      if (['captured', 'authorized'].includes(rzpState)) {
        const refundRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`,
          {
            method: 'POST',
            headers: {
              Authorization: razorpayBasicAuthHeader(keyId, keySecret),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: Number(paymentRow.amount_paise),
              notes: {
                luxe_payment_id: paymentRow.id,
                expired_reservation_refund: 'true',
                reason: `Checkout reservation was already ${paymentRow.status}`,
              },
            }),
            signal: AbortSignal.timeout(15000),
          }
        );
        const refundBody = await refundRes.json().catch(() => ({}));
        const refundInitiated = Boolean(refundRes.ok && refundBody?.id);
        return jsonResponse(
          {
            verified: false,
            conflict: true,
            requiresRefund: true,
            refundInitiated,
            refundId: refundBody?.id || null,
            status: paymentRow.status,
            error: refundInitiated
              ? `Your checkout reservation expired before capture, so an automatic refund (${refundBody.id}) was initiated.`
              : `Your checkout reservation expired before verification. Contact support with Payment ID ${paymentId} for refund assistance.`,
          },
          409,
          headers
        );
      }

      return jsonResponse(
        {
          verified: false,
          status: paymentRow.status,
          error: `This checkout session is already ${paymentRow.status}. Please initiate a new payment attempt.`,
        },
        409,
        headers
      );
    }

    let finalRzpStatus = String(rzpPayment.status || '').toLowerCase();

    if (finalRzpStatus === 'authorized') {
      const capRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: razorpayBasicAuthHeader(keyId, keySecret),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: Number(paymentRow.amount_paise),
            currency: 'INR',
          }),
          signal: AbortSignal.timeout(15000),
        }
      );
      const capData = await capRes.json().catch(() => ({}));
      if (capRes.ok && capData?.status) {
        finalRzpStatus = String(capData.status).toLowerCase();
      }
    }

    if (finalRzpStatus !== 'captured') {
      if (finalRzpStatus === 'created' || finalRzpStatus === 'authorized') {
        const { error: authUpdErr } = await serviceClient
          .from('payments')
          .update({
            status: finalRzpStatus === 'authorized' ? 'Authorized' : 'Pending',
            gateway_payment_id: paymentId,
            updated_at: new Date().toISOString(),
          })
          .eq('id', paymentRow.id)
          .eq('status', 'Pending');

        if (authUpdErr) {
          console.error('Failed updating Authorized/Pending payment state:', authUpdErr);
        }

        return jsonResponse(
          {
            verified: false,
            status: finalRzpStatus === 'authorized' ? 'Authorized' : 'Pending',
            gatewayStatus: finalRzpStatus,
            message: `Payment is currently "${finalRzpStatus}" at Razorpay and awaiting capture.`,
          },
          202,
          headers
        );
      }

      const failMsg = rzpPayment.error_description || `Razorpay status is "${finalRzpStatus}".`;
      await serviceClient.rpc('mark_razorpay_payment_failed', {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_failure_reason: failMsg,
        p_notify_buyer: true,
        p_webhook_event_id: null,
      });

      return jsonResponse({ verified: false, status: 'Failed', message: failMsg }, 400, headers);
    }

    // 3. Atomic RPC verification OR controlled conflict recording
    const methodLabel = rzpPayment.method
      ? `Razorpay (${String(rzpPayment.method).toUpperCase()})`
      : 'Razorpay';

    const { data: rpcRes, error: rpcErr } = await serviceClient.rpc(
      'finalize_verified_razorpay_payment',
      {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_signature: signature,
        p_method_label: methodLabel,
        p_metadata: {
          razorpay_method: rzpPayment.method || null,
          razorpay_bank: rzpPayment.bank || null,
          razorpay_vpa: rzpPayment.vpa || null,
        },
        p_webhook_event_id: null,
      }
    );

    if (rpcErr || !rpcRes) {
      console.error('finalize_verified_razorpay_payment RPC error:', rpcErr);
      return jsonResponse({ error: 'Database verification lock failed.' }, 500, headers);
    }

    // 4. Controlled Refund Workflow if a concurrent buyer secured the property first
    if (rpcRes.conflict && rpcRes.requiresRefund) {
      const refundOutcome = await issueControlledConflictRefund({
        serviceClient,
        keyId,
        keySecret,
        paymentRecordId: String(rpcRes.paymentId || paymentRow.id),
        gatewayPaymentId: String(rpcRes.gatewayPaymentId || paymentId),
        amountPaise: Number(rpcRes.amountPaise || paymentRow.amount_paise),
        amountInr: Number(rpcRes.amount || paymentRow.amount),
        reason: `Automatic conflict refund: ${rpcRes.message || 'Property secured concurrently by another buyer.'}`,
      });

      return jsonResponse(
        {
          verified: false,
          conflict: true,
          requiresRefund: true,
          refundInitiated: refundOutcome.refundInitiated,
          refundId: refundOutcome.refundId || null,
          status: refundOutcome.status || 'Refund_Required',
          error: refundOutcome.refundInitiated
            ? `Another buyer secured this property first. Controlled refund ${refundOutcome.refundId} was automatically initiated.`
            : `${rpcRes.message} Payment recorded as Refund_Required for Administrator refund.`,
        },
        409,
        headers
      );
    }

    return jsonResponse(
      {
        verified: Boolean(rpcRes.verified),
        alreadyProcessed: Boolean(rpcRes.alreadyProcessed),
        status: rpcRes.status || 'Verified',
        transactionId: rpcRes.transactionId || paymentId,
        paymentId: rpcRes.paymentId || paymentRow.id,
      },
      200,
      headers
    );
  } catch (err) {
    console.error('verify-payment error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal verification error.' },
      500,
      headers
    );
  }
});
