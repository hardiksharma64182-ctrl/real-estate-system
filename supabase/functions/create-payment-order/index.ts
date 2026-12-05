// Supabase Edge Function: create-payment-order
// Acquires an exclusive short-lived (10-minute) property checkout reservation via
// reserve_property_checkout(), creates a Razorpay Test Mode Order using authoritative
// DB pricing, and releases the reservation immediately if Razorpay order creation fails.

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
const RESERVATION_MINUTES = 10;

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
      return jsonResponse({ error: 'Authentication required. Please sign in again.' }, 401, headers);
    }

    if (caller.profile.role !== 'customer') {
      return jsonResponse(
        { error: 'Only registered Buyer accounts can initiate online property purchases.' },
        403,
        headers
      );
    }

    const body = parsedBody.data;
    const propertyId = String(body?.propertyId || '').trim();
    const purchaseRequestId = body?.purchaseRequestId ? String(body.purchaseRequestId).trim() : null;

    if (!propertyId) {
      return jsonResponse({ error: 'propertyId is required.' }, 400, headers);
    }

    const { keyId, keySecret, environment } = getRazorpayCredentials();

    // Validate caller isn't owner & validate linked purchaseRequestId if provided
    const { data: propCheck } = await serviceClient
      .from('properties')
      .select('id, owner_id')
      .eq('id', propertyId)
      .maybeSingle();

    if (
      propCheck &&
      caller.profile.owner_id &&
      String(caller.profile.owner_id) === String(propCheck.owner_id)
    ) {
      return jsonResponse({ error: 'You cannot pay to purchase your own listed property.' }, 403, headers);
    }

    if (purchaseRequestId) {
      const { data: reqRow, error: reqErr } = await serviceClient
        .from('purchase_requests')
        .select('id, user_id, property_id, status')
        .eq('id', purchaseRequestId)
        .maybeSingle();

      if (reqErr || !reqRow) {
        return jsonResponse({ error: 'Referenced purchase request not found.' }, 404, headers);
      }
      if (reqRow.user_id !== caller.user.id || reqRow.property_id !== propertyId) {
        return jsonResponse({ error: 'Unauthorized purchase request reference.' }, 403, headers);
      }
      if (['Rejected', 'Cancelled', 'Completed'].includes(reqRow.status)) {
        return jsonResponse(
          { error: `Purchase request is already ${reqRow.status.toLowerCase()}.` },
          409,
          headers
        );
      }
    }

    const buyerName = (caller.profile.name || caller.profile.email?.split('@')[0] || 'Buyer').trim();
    const buyerEmail = (caller.profile.email || caller.user.email || '').trim().toLowerCase();

    // 1. Acquire atomic 10-minute single-buyer checkout reservation in Postgres BEFORE calling Razorpay
    const { data: reserveRes, error: reserveErr } = await serviceClient.rpc(
      'reserve_property_checkout',
      {
        p_property_id: propertyId,
        p_user_id: caller.user.id,
        p_buyer_name: buyerName,
        p_buyer_email: buyerEmail,
        p_buyer_phone: caller.profile.phone || null,
        p_purchase_request_id: purchaseRequestId,
        p_environment: environment,
        p_reservation_minutes: RESERVATION_MINUTES,
      }
    );

    if (reserveErr) {
      console.error('reserve_property_checkout error:', reserveErr);
      return jsonResponse({ error: 'Could not reserve property checkout slot.' }, 500, headers);
    }

    if (!reserveRes?.ok) {
      return jsonResponse(
        { error: reserveRes?.error || 'Checkout reservation unavailable.' },
        Number(reserveRes?.status) || 409,
        headers
      );
    }

    const paymentRecordId = reserveRes.paymentRecordId as string;
    const purchaseId = reserveRes.purchaseId as string;
    const amountInr = Number(reserveRes.amount);
    const amountPaise = Number(reserveRes.amountPaise);
    const receipt = `le_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;

    // 2. Create Razorpay Order in Test Mode
    let rzpData: Record<string, unknown> = {};
    let rzpOk = false;
    try {
      const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: razorpayBasicAuthHeader(keyId, keySecret),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            property_id: propertyId,
            property_name: String(reserveRes.propertyName || '').slice(0, 80),
            user_id: caller.user.id,
            purchase_request_id: purchaseRequestId || '',
            environment,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      rzpOk = rzpResponse.ok;
      rzpData = (await rzpResponse.json().catch(() => ({}))) as Record<string, unknown>;
    } catch (fetchErr) {
      console.error('Razorpay API network error:', fetchErr);
    }

    if (!rzpOk || !rzpData?.id) {
      // Immediately release property reservation so other buyers are not blocked
      const errMsg =
        (rzpData?.error as Record<string, unknown> | undefined)?.description ||
        'Razorpay order creation failed. Check Test Mode API keys or property amount limits.';
      await serviceClient.rpc('release_payment_reservation', {
        p_payment_record_id: paymentRecordId,
        p_reason: String(errMsg),
      });
      return jsonResponse({ error: String(errMsg) }, 502, headers);
    }

    const rzpOrderId = String(rzpData.id);
    const nowIso = new Date().toISOString();

    // 3. Attach gateway_order_id to the reserved Pending record
    const { error: payUpdErr } = await serviceClient
      .from('payments')
      .update({
        gateway_order_id: rzpOrderId,
        transaction_id: rzpOrderId,
        metadata: {
          receipt,
          razorpay_order_status: rzpData.status || 'created',
          reservation_expires_at: reserveRes.reservationExpiresAt,
        },
        updated_at: nowIso,
      })
      .eq('id', paymentRecordId);

    if (payUpdErr) {
      console.error('Failed linking gateway_order_id to payment reservation:', payUpdErr);
      await serviceClient.rpc('release_payment_reservation', {
        p_payment_record_id: paymentRecordId,
        p_reason: 'Failed persisting Razorpay order reference locally.',
      });
      return jsonResponse({ error: 'Could not persist Razorpay order reference. Please retry.' }, 500, headers);
    }

    const { error: purUpdErr } = await serviceClient
      .from('purchases')
      .update({ transaction_id: rzpOrderId, updated_at: nowIso })
      .eq('id', purchaseId);

    if (purUpdErr) {
      console.error('Failed linking transaction_id to purchase record:', purUpdErr);
    }

    return jsonResponse(
      {
        keyId,
        orderId: rzpOrderId,
        amount: amountInr,
        amountPaise,
        currency: 'INR',
        environment,
        paymentRecordId,
        purchaseId,
        reservationExpiresAt: reserveRes.reservationExpiresAt,
        reservationSeconds: RESERVATION_MINUTES * 60,
        propertyName: reserveRes.propertyName,
        propertyLocation: reserveRes.propertyLocation,
        prefill: {
          name: buyerName,
          email: buyerEmail,
          contact: caller.profile.phone || '',
        },
      },
      200,
      headers
    );
  } catch (err) {
    console.error('create-payment-order error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal payment order error.' },
      500,
      headers
    );
  }
});
