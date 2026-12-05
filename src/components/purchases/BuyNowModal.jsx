import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { dataService } from '../../services/dataService';
import { formatCurrency } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import { StatusBadge } from '../common/Badge';
import {
  X,
  ShoppingBag,
  FileCheck2,
  CreditCard,
  ShieldCheck,
  MapPin,
  Building,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Lock,
  Sparkles,
} from 'lucide-react';

const loadRazorpayCheckoutScript = () => {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }

    let script = document.querySelector('script[data-razorpay-checkout="true"]');
    if (script && script.dataset.loadFailed === 'true') {
      script.remove();
      script = null;
    }

    const timeoutId = setTimeout(() => {
      reject(new Error('Razorpay Checkout SDK timed out while loading. Please retry.'));
    }, 15000);

    const handleSuccess = () => {
      clearTimeout(timeoutId);
      resolve(true);
    };

    const handleFailure = () => {
      clearTimeout(timeoutId);
      if (script) script.dataset.loadFailed = 'true';
      reject(new Error('Failed to load Razorpay Checkout SDK. Check network connection.'));
    };

    if (script) {
      script.addEventListener('load', handleSuccess, { once: true });
      script.addEventListener('error', handleFailure, { once: true });
      return;
    }

    script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.addEventListener('load', handleSuccess, { once: true });
    script.addEventListener('error', handleFailure, { once: true });
    document.body.appendChild(script);
  });
};

export const BuyNowModal = () => {
  const ctx = useApp();
  const targetProperty = ctx.purchaseProperty?.property || ctx.purchaseProperty || null;
  if (!targetProperty) return null;

  return (
    <BuyNowModalContent
      key={`${targetProperty.id}-${ctx.purchaseProperty?.initialMethod || 'request'}-${ctx.purchaseProperty?.purchaseRequestId || 'none'}`}
      targetProperty={targetProperty}
      initialMethod={ctx.purchaseProperty?.initialMethod || 'request'}
      explicitRequestId={ctx.purchaseProperty?.purchaseRequestId || null}
      {...ctx}
    />
  );
};

const BuyNowModalContent = ({
  targetProperty,
  initialMethod,
  explicitRequestId,
  setPurchaseProperty,
  currentUser,
  purchaseRequests = [],
  purchases = [],
  payments = [],
  submitPurchaseRequest,
  refreshData,
  addToast,
}) => {
  const [method, setMethod] = useState(initialMethod); // 'request' | 'online'
  const [buyerName, setBuyerName] = useState(currentUser?.name || '');
  const [buyerEmail] = useState(currentUser?.email || '');
  const [buyerPhone, setBuyerPhone] = useState(currentUser?.phone || '');
  const [financingType, setFinancingType] = useState('Direct Bank Transfer');
  const [offerPrice, setOfferPrice] = useState(targetProperty.price ? String(targetProperty.price) : '');
  const [buyerNotes, setBuyerNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [paymentStage, setPaymentStage] = useState('idle'); // 'idle' | 'creating_order' | 'checkout_open' | 'verifying' | 'completed' | 'pending' | 'failed'
  const [verifiedReceipt, setVerifiedReceipt] = useState(null);
  const [error, setError] = useState('');
  const [imgBroken, setImgBroken] = useState(false);

  const activeBuyerRequest = useMemo(() => {
    if (!targetProperty?.id || !currentUser?.id) return null;
    return purchaseRequests.find(
      (r) =>
        String(r.property_id) === String(targetProperty.id) &&
        r.user_id === currentUser.id &&
        ['Pending', 'Approved'].includes(r.status)
    );
  }, [purchaseRequests, targetProperty, currentUser]);

  const completedPurchase = useMemo(() => {
    if (!targetProperty?.id || !currentUser?.id) return null;
    const matchPurchase = purchases.find(
      (p) =>
        String(p.property_id) === String(targetProperty.id) &&
        p.user_id === currentUser.id &&
        ['Payment Verified', 'Sale Finalized', 'Completed'].includes(p.purchase_status)
    );
    if (matchPurchase) return matchPurchase;
    return payments.find(
      (p) =>
        String(p.property_id) === String(targetProperty.id) &&
        p.user_id === currentUser.id &&
        ['Authorized', 'Captured', 'Verified', 'Completed'].includes(p.status)
    );
  }, [purchases, payments, targetProperty, currentUser]);

  if (!targetProperty) return null;

  const primaryImg = getPrimaryPropertyImage(targetProperty);
  const effectiveRequestId = explicitRequestId || activeBuyerRequest?.id || null;

  const handleClose = () => {
    if (paymentStage === 'verifying' || submitting) return;
    setPurchaseProperty(null);
  };

  const handleRequestSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!currentUser?.id) {
      setError('Please sign in with your Buyer account to submit a purchase request.');
      return;
    }

    if (activeBuyerRequest) {
      setError(
        `You already have an active ${activeBuyerRequest.status.toLowerCase()} purchase request for this property.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitPurchaseRequest({
        property: targetProperty,
        buyerName,
        buyerEmail,
        buyerPhone,
        financingType,
        offerPrice,
        buyerNotes,
      });
      setPurchaseProperty(null);
    } catch (err) {
      setError(err?.message || 'Failed to submit purchase request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayOnline = async () => {
    if (submitting || paymentStage === 'creating_order' || paymentStage === 'verifying') return;
    setError('');

    if (!currentUser?.id) {
      setError('Please sign in with your Buyer account before initiating online payment.');
      return;
    }

    if (targetProperty.availability !== 'Available') {
      setError(`This property is currently "${targetProperty.availability}" and cannot be purchased online.`);
      return;
    }

    if (!Number.isFinite(Number(targetProperty.price)) || Number(targetProperty.price) < 1) {
      setError('This listing does not have a valid INR price (>= ₹1) configured for online payment.');
      return;
    }

    if (completedPurchase) {
      setError('You have already completed payment for this property.');
      return;
    }

    setSubmitting(true);
    setPaymentStage('creating_order');

    let createdOrder = null;
    let verificationStarted = false;

    try {
      await loadRazorpayCheckoutScript();

      createdOrder = await dataService.createRazorpayOrder({
        propertyId: targetProperty.id,
        purchaseRequestId: effectiveRequestId,
      });

      if (!createdOrder?.orderId || !createdOrder?.keyId) {
        throw new Error('Server did not return a valid Razorpay order.');
      }

      setPaymentStage('checkout_open');

      const options = {
        key: createdOrder.keyId,
        amount: createdOrder.amountPaise,
        currency: createdOrder.currency || 'INR',
        name: 'LUXE ESTATE',
        description: `Full Property Purchase — ${createdOrder.propertyName || targetProperty.name}`,
        order_id: createdOrder.orderId,
        prefill: {
          name: createdOrder.prefill?.name || buyerName || currentUser?.name || '',
          email: createdOrder.prefill?.email || currentUser?.email || '',
          contact: createdOrder.prefill?.contact || buyerPhone || '',
        },
        notes: {
          property_id: targetProperty.id,
          environment: createdOrder.environment || 'test',
        },
        timeout: createdOrder.reservationSeconds || 600,
        theme: {
          color: '#059669',
        },
        handler: async (response) => {
          verificationStarted = true;
          setPaymentStage('verifying');
          setError('');
          try {
            const verifyRes = await dataService.verifyRazorpayPayment({
              action: 'verify',
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            await refreshData();

            if (verifyRes?.verified && ['Verified', 'Completed'].includes(verifyRes?.status)) {
              setPaymentStage('completed');
              setVerifiedReceipt({
                transactionId: verifyRes.transactionId || response.razorpay_payment_id,
                orderId: response.razorpay_order_id,
                amount: createdOrder.amount,
                currency: createdOrder.currency || 'INR',
              });
              addToast({
                type: 'success',
                title: 'Payment Verified',
                message: `Payment ${verifyRes.transactionId || response.razorpay_payment_id} verified (awaiting Admin finalization).`,
              });
            } else if (verifyRes?.status === 'Pending' || verifyRes?.status === 'Authorized') {
              setPaymentStage('pending');
              addToast({
                type: 'info',
                title: 'Payment Pending Confirmation',
                message: verifyRes?.message || 'Payment is awaiting Razorpay capture confirmation.',
              });
            } else {
              setPaymentStage('failed');
              setError(verifyRes?.error || verifyRes?.message || 'Payment verification failed on server.');
            }
          } catch (verifyErr) {
            await refreshData().catch(() => {});
            const conflictPayload = verifyErr?.payload;
            setPaymentStage('failed');
            setError(verifyErr?.message || 'Server signature verification failed.');
            addToast({
              type: conflictPayload?.conflict ? 'warning' : 'error',
              title: conflictPayload?.conflict ? 'Concurrent Conflict — Refund Recorded' : 'Verification Failed',
              message: verifyErr?.message || 'Could not verify payment signature.',
            });
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: async () => {
            if (verificationStarted) return;
            try {
              await dataService.verifyRazorpayPayment({
                action: 'dismissed',
                razorpay_order_id: createdOrder.orderId,
              });
              await refreshData();
            } catch {
              // ignore cleanup errors on dismiss
            }
            setPaymentStage('idle');
            setSubmitting(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async (failureEvent) => {
        verificationStarted = true;
        const reason =
          failureEvent?.error?.description ||
          failureEvent?.error?.reason ||
          'Gateway reported payment failure.';
        try {
          await dataService.verifyRazorpayPayment({
            action: 'mark_failed',
            razorpay_order_id: createdOrder.orderId,
            razorpay_payment_id: failureEvent?.error?.metadata?.payment_id || '',
            failure_reason: reason,
          });
          await refreshData();
        } catch {
          // ignore
        }
        setPaymentStage('failed');
        setError(reason);
        setSubmitting(false);
        addToast({
          type: 'error',
          title: 'Payment Failed',
          message: reason,
        });
      });

      rzp.open();
    } catch (err) {
      if (createdOrder?.orderId && !verificationStarted) {
        try {
          await dataService.verifyRazorpayPayment({
            action: 'dismissed',
            razorpay_order_id: createdOrder.orderId,
          });
          await refreshData().catch(() => {});
        } catch {
          // ignore cleanup failure if order could not open
        }
      }
      setPaymentStage('failed');
      setError(err?.message || 'Unable to start Razorpay online payment.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl my-8 bg-[#071611] text-white rounded-3xl shadow-2xl border border-emerald-800/70 overflow-hidden">
        {/* Header */}
        <div className="bg-[#040f0b] border-b border-emerald-900/60 p-6 flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-amber-400 font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              Acquisition Concierge • INR Checkout
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1 tracking-tight">
              Purchase Property
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Submit a formal Purchase Request or pay the full listed price securely via Razorpay Test Mode.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={paymentStage === 'verifying'}
            aria-label="Close purchase modal"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
          {/* Property Summary Banner */}
          <div className="rounded-2xl bg-[#040d0a] border border-emerald-900/70 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-full sm:w-28 h-20 rounded-xl overflow-hidden bg-[#061510] border border-emerald-900/60 shrink-0">
              {primaryImg && !imgBroken ? (
                <img
                  src={primaryImg}
                  alt={targetProperty.name}
                  onError={() => setImgBroken(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-amber-400/50">
                  <Building className="w-6 h-6" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-base text-white truncate">{targetProperty.name}</h3>
                <StatusBadge status={targetProperty.availability} />
              </div>
              <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">{targetProperty.location}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="text-xl font-black text-amber-300">
                  {formatCurrency(targetProperty.price, 'INR')}
                </span>
                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold">
                  Full Listed Price (INR)
                </span>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{error}</div>
            </div>
          )}

          {completedPurchase && paymentStage !== 'completed' && (
            <div className="p-4 rounded-2xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-white">Verified Purchase Already Recorded</p>
                <p className="mt-0.5 text-emerald-200/80">
                  You already have a completed transaction for this property (Ref:{' '}
                  <span className="font-mono">{completedPurchase.transaction_id || completedPurchase.id}</span>).
                  View full details in your My Purchases tab.
                </p>
              </div>
            </div>
          )}

          {/* Purchase Mode Selector */}
          {paymentStage !== 'completed' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setMethod('request');
                  setError('');
                }}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  method === 'request'
                    ? 'bg-emerald-950/60 border-amber-400 shadow-lg shadow-amber-500/10'
                    : 'bg-[#040d0a] border-emerald-900/70 hover:border-emerald-700'
                }`}
              >
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                  <FileCheck2 className="w-4 h-4" />
                  <span>A. Request to Purchase</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                  Submit an offer or purchase intent for Owner &amp; Admin review before settlement.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMethod('online');
                  setError('');
                }}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  method === 'online'
                    ? 'bg-emerald-950/60 border-amber-400 shadow-lg shadow-amber-500/10'
                    : 'bg-[#040d0a] border-emerald-900/70 hover:border-emerald-700'
                }`}
              >
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                  <CreditCard className="w-4 h-4" />
                  <span>B. Pay Online (Razorpay)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                  Pay the exact listed INR price via Razorpay Test Mode with cryptographic verification.
                </p>
              </button>
            </div>
          )}

          {/* Option A: Request to Purchase Form */}
          {method === 'request' && paymentStage !== 'completed' && (
            <form onSubmit={handleRequestSubmit} className="space-y-4">
              {activeBuyerRequest && (
                <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-300">
                      Existing {activeBuyerRequest.status} Purchase Request
                    </span>
                    <StatusBadge status={activeBuyerRequest.status} />
                  </div>
                  <p className="text-slate-300">
                    Duplicate purchase requests for the same property are prevented.{' '}
                    {activeBuyerRequest.status === 'Approved'
                      ? 'Your request is approved — you can switch to Pay Online to complete payment.'
                      : 'Please wait for Owner or Admin review in My Purchases.'}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Buyer Full Name *
                  </label>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    required
                    disabled={Boolean(activeBuyerRequest)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Contact Email *
                  </label>
                  <input
                    type="email"
                    value={buyerEmail}
                    disabled
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a]/60 border border-emerald-900/60 text-sm text-slate-400 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    disabled={Boolean(activeBuyerRequest)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Proposed Offer (INR ₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={offerPrice}
                    onChange={(e) => setOfferPrice(e.target.value)}
                    disabled={Boolean(activeBuyerRequest)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-sm text-amber-300 font-bold focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Settlement / Financing Preference
                </label>
                <select
                  value={financingType}
                  onChange={(e) => setFinancingType(e.target.value)}
                  disabled={Boolean(activeBuyerRequest)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                >
                  <option value="Direct Bank Transfer">Direct Bank Transfer (NEFT / RTGS)</option>
                  <option value="Home Loan / Mortgage">Home Loan / Mortgage Pre-Approved</option>
                  <option value="Escrow Settlement">Escrow Settlement</option>
                  <option value="Full Online Payment">Follow-Up Online Payment</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Notes for Property Owner &amp; Admin
                </label>
                <textarea
                  rows={3}
                  value={buyerNotes}
                  onChange={(e) => setBuyerNotes(e.target.value)}
                  disabled={Boolean(activeBuyerRequest)}
                  placeholder="Share preferred closing timeline, inspection contingencies, or financing details..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 resize-none disabled:opacity-60"
                />
              </div>

              <div className="pt-3 border-t border-emerald-900/60 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || Boolean(activeBuyerRequest) || Boolean(completedPurchase)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingBag className="w-4 h-4" />}
                  <span>{submitting ? 'Submitting...' : 'Submit Purchase Request'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Option B: Pay Online (Razorpay Test Mode) */}
          {method === 'online' && paymentStage !== 'completed' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#040d0a] border border-emerald-900/70 p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Payment Gateway</span>
                  <span className="font-bold text-amber-300">Razorpay (Test Mode • INR)</span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Price Source</span>
                  <span className="font-semibold text-emerald-300">Server-Validated Listing Price</span>
                </div>
                {effectiveRequestId && (
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Linked Purchase Request</span>
                    <span className="font-mono text-white">{effectiveRequestId}</span>
                  </div>
                )}
                <div className="pt-3 border-t border-emerald-900/60 flex items-center justify-between">
                  <span className="text-sm font-bold text-white">Total Payable Amount</span>
                  <span className="text-2xl font-black text-amber-300">
                    {formatCurrency(targetProperty.price, 'INR')}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-950/35 border border-emerald-800/60 text-[11px] text-emerald-200 flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Orders are created exclusively on our Supabase Edge Server from authoritative{' '}
                  <code>properties.price</code> records. Payment status updates only after HMAC-SHA256
                  signature verification and server confirmation with Razorpay.
                </p>
              </div>

              {paymentStage === 'pending' && (
                <div className="p-4 rounded-2xl bg-sky-950/50 border border-sky-500/40 text-xs text-sky-200">
                  Your payment is currently <strong>Pending</strong> bank confirmation. Status will update
                  automatically in <strong>My Purchases</strong> via Razorpay webhook.
                </div>
              )}

              <div className="pt-3 border-t border-emerald-900/60 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={paymentStage === 'verifying'}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-300 hover:text-white cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handlePayOnline}
                  disabled={
                    submitting ||
                    paymentStage === 'pending' ||
                    paymentStage === 'checkout_open' ||
                    Boolean(completedPurchase) ||
                    targetProperty.availability !== 'Available' ||
                    !Number.isFinite(Number(targetProperty.price)) ||
                    Number(targetProperty.price) < 1
                  }
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500 hover:brightness-105 text-slate-950 font-extrabold text-xs shadow-lg cursor-pointer disabled:opacity-50"
                >
                  {paymentStage === 'creating_order' || paymentStage === 'verifying' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {paymentStage === 'verifying'
                          ? 'Verifying Signature...'
                          : 'Creating Secure Order...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Pay {formatCurrency(targetProperty.price, 'INR')} via Razorpay Test</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Verified Success State */}
          {paymentStage === 'completed' && verifiedReceipt && (
            <div className="rounded-2xl bg-emerald-950/50 border border-emerald-500/40 p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-[0.2em] text-emerald-300 font-bold">
                  Server Signature Verified • Stage 2 Complete
                </span>
                <h3 className="text-xl font-bold text-white mt-1">Payment Verified (Awaiting Final Sale Closing)</h3>
                <p className="text-xs text-slate-300 mt-1">
                  Your test-mode payment of{' '}
                  <strong className="text-amber-300">
                    {formatCurrency(verifiedReceipt.amount, verifiedReceipt.currency)}
                  </strong>{' '}
                  for <strong>{targetProperty.name}</strong> has been captured and verified. An administrator will review and complete final legal sale transfer.
                </p>
              </div>

              <div className="rounded-xl bg-[#040d0a] border border-emerald-900/70 p-4 text-left text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Transaction ID</span>
                  <span className="font-mono text-emerald-300 font-bold">{verifiedReceipt.transactionId}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Razorpay Order ID</span>
                  <span className="font-mono text-white">{verifiedReceipt.orderId}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Environment</span>
                  <span className="text-amber-300 font-bold">Razorpay Test Mode</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer"
              >
                Done &amp; View My Purchases
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
