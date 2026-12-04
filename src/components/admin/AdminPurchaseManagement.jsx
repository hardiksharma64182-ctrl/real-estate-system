import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import { StatusBadge } from '../common/Badge';
import {
  ShoppingBag,
  Search,
  RefreshCw,
  CheckCircle,
  XCircle,
  CreditCard,
  Clock,
  AlertTriangle,
  RotateCcw,
  Building,
  User,
  Download,
  Award,
  FileCheck2,
} from 'lucide-react';

const FILTER_TABS = [
  { id: 'all', label: 'All Purchases' },
  { id: 'pending_requests', label: 'Pending Requests' },
  { id: 'approved_requests', label: 'Approved Requests' },
  { id: 'rejected_requests', label: 'Rejected Requests' },
  { id: 'online_payments', label: 'Online Payments' },
  { id: 'completed', label: 'Completed Purchases' },
  { id: 'failed', label: 'Failed Payments' },
];

export const AdminPurchaseManagement = () => {
  const {
    properties = [],
    owners = [],
    purchaseRequests = [],
    purchases = [],
    payments = [],
    reviewPurchaseRequest,
    refundPayment,
    recordVerifiedSettlement,
    finalizePropertySale,
    refreshData,
    addToast,
  } = useApp();

  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [decisionNotes, setDecisionNotes] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);
  const [settlementTarget, setSettlementTarget] = useState(null);
  const [settlementMethod, setSettlementMethod] = useState('bank_transfer');
  const [settlementReference, setSettlementReference] = useState('');
  const [settlementNotes, setSettlementNotes] = useState('');
  const [verifyingSettlement, setVerifyingSettlement] = useState(false);
  const [finalizeTarget, setFinalizeTarget] = useState(null);
  const [closingNotes, setClosingNotes] = useState('');
  const [finalizing, setFinalizing] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState({});

  const propertyMap = useMemo(
    () => new Map(properties.map((p) => [String(p.id), p])),
    [properties]
  );
  const ownerMap = useMemo(
    () => new Map(owners.map((o) => [String(o.id), o])),
    [owners]
  );
  const requestMap = useMemo(
    () => new Map(purchaseRequests.map((r) => [r.id, r])),
    [purchaseRequests]
  );
  const paymentMap = useMemo(
    () => new Map(payments.map((p) => [p.id, p])),
    [payments]
  );

  // Combine unified purchases with any unlinked requests or payments
  const unifiedRecords = useMemo(() => {
    const records = purchases.map((pur) => {
      const prop = propertyMap.get(String(pur.property_id)) || null;
      const owner = ownerMap.get(String(pur.owner_id || prop?.owner_id || '')) || null;
      const req = pur.purchase_request_id ? requestMap.get(pur.purchase_request_id) : null;
      const pay = pur.payment_id ? paymentMap.get(pur.payment_id) : null;

      return {
        key: pur.id,
        purchaseId: pur.id,
        requestId: req?.id || pur.purchase_request_id || null,
        paymentId: pay?.id || pur.payment_id || null,
        property: prop,
        propertyId: pur.property_id,
        propertyName: pur.property_name || prop?.name || 'Property',
        propertyLocation: pur.property_location || prop?.location || '-',
        propertyImage: pur.property_image || prop?.image || null,
        ownerName: owner?.name || 'Owner',
        buyerName: pur.buyer_name || req?.buyer_name || pay?.customer_name || 'Buyer',
        buyerEmail: pur.buyer_email || req?.buyer_email || pay?.customer_email || '-',
        buyerPhone: req?.buyer_phone || pay?.customer_phone || '',
        method: pur.purchase_method || (pay ? 'online_payment' : 'request_to_purchase'),
        requestStatus: req?.status || pur.request_status || 'Not Required',
        paymentStatus: pay?.status || pur.payment_status || 'Not Required',
        purchaseStatus: pur.purchase_status || 'Pending',
        amount: pay?.amount ?? req?.offer_price ?? pur.amount ?? prop?.price ?? 0,
        currency: pay?.currency || pur.currency || 'INR',
        listedPrice: req?.listed_price ?? prop?.price ?? pur.amount ?? 0,
        transactionId: pay?.gateway_payment_id || pay?.transaction_id || pur.transaction_id || null,
        gatewayOrderId: pay?.gateway_order_id || null,
        gatewayPaymentId: pay?.gateway_payment_id || null,
        paymentEnvironment: pay?.payment_environment || null,
        buyerNotes: req?.buyer_notes || null,
        decisionNotes: req?.decision_notes || null,
        reviewerRole: req?.reviewer_role || null,
        failureReason: pay?.failure_reason || null,
        conflictDetected: Boolean(pay?.conflict_detected) || pur.purchase_status === 'Conflict - Refund Required',
        conflictReason: pay?.conflict_reason || null,
        settlementVerified: Boolean(pur.settlement_verified),
        settlementType: pur.settlement_type || null,
        settlementReference: pur.settlement_reference || null,
        refundId: pay?.refund_id || null,
        refundReason: pay?.refund_reason || null,
        createdAt: pur.created_at || pay?.created_at || req?.created_at,
      };
    });

    const seenReqIds = new Set(records.map((r) => r.requestId).filter(Boolean));
    const seenPayIds = new Set(records.map((r) => r.paymentId).filter(Boolean));

    purchaseRequests
      .filter((r) => !seenReqIds.has(r.id))
      .forEach((req) => {
        const prop = propertyMap.get(String(req.property_id)) || null;
        const owner = ownerMap.get(String(req.owner_id || prop?.owner_id || '')) || null;
        records.push({
          key: `req-${req.id}`,
          purchaseId: null,
          requestId: req.id,
          paymentId: null,
          property: prop,
          propertyId: req.property_id,
          propertyName: req.property_name || prop?.name || 'Property',
          propertyLocation: req.property_location || prop?.location || '-',
          propertyImage: prop?.image || null,
          ownerName: owner?.name || 'Owner',
          buyerName: req.buyer_name,
          buyerEmail: req.buyer_email,
          buyerPhone: req.buyer_phone || '',
          method: 'request_to_purchase',
          requestStatus: req.status,
          paymentStatus: 'Not Required',
          purchaseStatus: req.status,
          amount: req.offer_price || req.listed_price || 0,
          currency: req.currency || 'INR',
          listedPrice: req.listed_price || prop?.price || 0,
          transactionId: null,
          gatewayOrderId: null,
          gatewayPaymentId: null,
          paymentEnvironment: null,
          buyerNotes: req.buyer_notes || null,
          decisionNotes: req.decision_notes || null,
          reviewerRole: req.reviewer_role || null,
          failureReason: null,
          refundId: null,
          refundReason: null,
          createdAt: req.created_at,
        });
      });

    payments
      .filter((p) => !seenPayIds.has(p.id))
      .forEach((pay) => {
        const prop = propertyMap.get(String(pay.property_id)) || null;
        const owner = ownerMap.get(String(prop?.owner_id || '')) || null;
        records.push({
          key: `pay-${pay.id}`,
          purchaseId: null,
          requestId: pay.purchase_request_id || null,
          paymentId: pay.id,
          property: prop,
          propertyId: pay.property_id,
          propertyName: pay.property_name || prop?.name || 'Property',
          propertyLocation: prop?.location || '-',
          propertyImage: prop?.image || null,
          ownerName: owner?.name || 'Owner',
          buyerName: pay.customer_name,
          buyerEmail: pay.customer_email,
          buyerPhone: pay.customer_phone || '',
          method: 'online_payment',
          requestStatus: 'Not Required',
          paymentStatus: pay.status,
          purchaseStatus: pay.status,
          amount: pay.amount,
          currency: pay.currency || 'INR',
          listedPrice: prop?.price ?? pay.amount,
          transactionId: pay.gateway_payment_id || pay.transaction_id || null,
          gatewayOrderId: pay.gateway_order_id || null,
          gatewayPaymentId: pay.gateway_payment_id || null,
          paymentEnvironment: pay.payment_environment || null,
          buyerNotes: null,
          decisionNotes: null,
          reviewerRole: null,
          failureReason: pay.failure_reason || null,
          refundId: pay.refund_id || null,
          refundReason: pay.refund_reason || null,
          createdAt: pay.created_at,
        });
      });

    return records.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [purchases, purchaseRequests, payments, propertyMap, ownerMap, requestMap, paymentMap]);

  const counts = useMemo(() => {
    const isCompletedOrVerified = (r) =>
      ['Payment Verified', 'Sale Finalized', 'Completed'].includes(r.purchaseStatus) ||
      ['Verified', 'Completed', 'Captured'].includes(r.paymentStatus);
    return {
      all: unifiedRecords.length,
      pending_requests: unifiedRecords.filter((r) => r.requestStatus === 'Pending').length,
      approved_requests: unifiedRecords.filter((r) => r.requestStatus === 'Approved').length,
      rejected_requests: unifiedRecords.filter((r) => r.requestStatus === 'Rejected').length,
      online_payments: unifiedRecords.filter(
        (r) => r.method === 'online_payment' || r.paymentId !== null
      ).length,
      completed: unifiedRecords.filter(isCompletedOrVerified).length,
      failed: unifiedRecords.filter(
        (r) =>
          ['Failed', 'Expired', 'Refund_Required'].includes(r.paymentStatus) ||
          ['Failed', 'Expired', 'Conflict - Refund Required'].includes(r.purchaseStatus)
      ).length,
    };
  }, [unifiedRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedRecords.filter((rec) => {
      let matchesTab = true;
      if (activeFilter === 'pending_requests') matchesTab = rec.requestStatus === 'Pending';
      else if (activeFilter === 'approved_requests') matchesTab = rec.requestStatus === 'Approved';
      else if (activeFilter === 'rejected_requests') matchesTab = rec.requestStatus === 'Rejected';
      else if (activeFilter === 'online_payments') {
        matchesTab = rec.method === 'online_payment' || rec.paymentId !== null;
      } else if (activeFilter === 'completed') {
        matchesTab =
          ['Payment Verified', 'Sale Finalized', 'Completed'].includes(rec.purchaseStatus) ||
          ['Verified', 'Completed', 'Captured'].includes(rec.paymentStatus);
      } else if (activeFilter === 'failed') {
        matchesTab =
          ['Failed', 'Expired', 'Refund_Required'].includes(rec.paymentStatus) ||
          ['Failed', 'Expired', 'Conflict - Refund Required'].includes(rec.purchaseStatus);
      }

      const matchesQuery =
        !q ||
        rec.propertyName?.toLowerCase().includes(q) ||
        rec.buyerName?.toLowerCase().includes(q) ||
        rec.buyerEmail?.toLowerCase().includes(q) ||
        rec.transactionId?.toLowerCase().includes(q) ||
        rec.gatewayOrderId?.toLowerCase().includes(q) ||
        rec.requestId?.toLowerCase().includes(q);

      return matchesTab && matchesQuery;
    });
  }, [unifiedRecords, activeFilter, searchQuery]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleReview = async (requestId, status) => {
    if (!requestId || busyId) return;
    setBusyId(requestId);
    try {
      await reviewPurchaseRequest(requestId, status, decisionNotes[requestId] || '');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    if (!refundTarget?.paymentId || refunding) return;
    setRefunding(true);
    try {
      await refundPayment({
        paymentId: refundTarget.paymentId,
        reason: refundReason.trim() || 'Refund approved by Administrator',
      });
      setRefundTarget(null);
      setRefundReason('');
    } finally {
      setRefunding(false);
    }
  };

  const handleSettlementSubmit = async (e) => {
    e.preventDefault();
    if (!settlementTarget?.purchaseId || verifyingSettlement) return;
    setVerifyingSettlement(true);
    try {
      await recordVerifiedSettlement({
        purchaseId: settlementTarget.purchaseId,
        settlementMethod,
        settlementReference: settlementReference.trim(),
        settledAmount: Number(settlementTarget.amount),
        settlementNotes: settlementNotes.trim(),
      });
      setSettlementTarget(null);
      setSettlementReference('');
      setSettlementNotes('');
    } finally {
      setVerifyingSettlement(false);
    }
  };

  const handleFinalizeSubmit = async (e) => {
    e.preventDefault();
    if (!finalizeTarget?.purchaseId || finalizing) return;
    setFinalizing(true);
    try {
      await finalizePropertySale({
        purchaseId: finalizeTarget.purchaseId,
        closingNotes: closingNotes.trim(),
      });
      setFinalizeTarget(null);
      setClosingNotes('');
    } finally {
      setFinalizing(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Property',
      'Buyer',
      'Email',
      'Method',
      'Amount',
      'Currency',
      'Request Status',
      'Payment Status',
      'Transaction ID',
      'Date',
    ];
    const rows = filteredRecords.map((r) => [
      r.propertyName,
      r.buyerName,
      r.buyerEmail,
      r.method,
      r.amount,
      r.currency,
      r.requestStatus,
      r.paymentStatus,
      r.transactionId || r.gatewayOrderId || '-',
      r.createdAt,
    ]);
    const csv = [
      headers.join(','),
      ...rows.map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `luxe-estate-purchases-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast({ type: 'success', title: 'Export Complete', message: 'Purchases CSV downloaded.' });
  };

  return (
    <div className="flex-1 p-6 sm:p-10 max-w-7xl mx-auto w-full space-y-8 text-white">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-emerald-900/60">
        <div>
          <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
            Acquisition &amp; Settlement Control
          </span>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight mt-1">
            Purchase Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Review Purchase Requests, audit Razorpay Test Mode transactions, and authorize verified refunds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            className="p-2.5 rounded-xl border border-emerald-800 bg-[#081b15] hover:border-amber-400/50 text-slate-200 cursor-pointer"
            title="Refresh purchases"
          >
            <RefreshCw className={`w-4 h-4 text-amber-400 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 text-xs font-extrabold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Purchases CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-3xl luxury-card">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center mb-3">
            <Clock className="w-5 h-5" />
          </div>
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
            Pending Requests
          </span>
          <div className="text-2xl font-black text-amber-300 mt-1">{counts.pending_requests}</div>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Awaiting Admin/Owner review</span>
        </div>

        <div className="p-5 rounded-3xl luxury-card">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mb-3">
            <CheckCircle className="w-5 h-5" />
          </div>
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
            Completed Purchases
          </span>
          <div className="text-2xl font-black text-emerald-400 mt-1">{counts.completed}</div>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Verified &amp; settled</span>
        </div>

        <div className="p-5 rounded-3xl luxury-card">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center mb-3">
            <CreditCard className="w-5 h-5" />
          </div>
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
            Online Payments
          </span>
          <div className="text-2xl font-black text-white mt-1">{counts.online_payments}</div>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Razorpay Test Mode orders</span>
        </div>

        <div className="p-5 rounded-3xl luxury-card">
          <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center mb-3">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
            Failed Payments
          </span>
          <div className="text-2xl font-black text-rose-300 mt-1">{counts.failed}</div>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Declined / abandoned attempts</span>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="p-6 rounded-3xl luxury-card space-y-5">
        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow-md'
                    : 'bg-[#040d0a] border border-emerald-900/60 text-slate-300 hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    active ? 'bg-slate-950/20 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {counts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by buyer, property, order ID, or transaction ID..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* List */}
        {filteredRecords.length === 0 ? (
          <div className="py-12 text-center text-slate-400">
            <ShoppingBag className="w-10 h-10 text-amber-400/40 mx-auto mb-2" />
            <p className="font-bold text-white text-sm">No purchase records in this view</p>
            <p className="text-xs mt-1">
              Buyer purchase requests and Razorpay Test Mode transactions will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRecords.map((rec) => {
              const thumb = getPrimaryPropertyImage(rec.property || { image: rec.propertyImage });
              const thumbBroken = thumb && brokenThumbs[rec.key] === thumb;
              const canReviewRequest = Boolean(rec.requestId && rec.requestStatus === 'Pending');
              const canRefund = Boolean(
                rec.paymentId &&
                  ['Verified', 'Completed', 'Captured', 'Refund_Required'].includes(rec.paymentStatus) &&
                  rec.gatewayPaymentId
              );
              const canVerifySettlement = Boolean(
                rec.purchaseId &&
                  rec.method === 'request_to_purchase' &&
                  rec.requestStatus === 'Approved' &&
                  !rec.settlementVerified &&
                  rec.property &&
                  ['Available', 'Under Offer'].includes(rec.property.availability) &&
                  !['Sale Finalized', 'Refunded', 'Conflict - Refund Required'].includes(rec.purchaseStatus)
              );
              const canFinalizeSale = Boolean(
                rec.purchaseId &&
                  rec.settlementVerified &&
                  rec.purchaseStatus === 'Payment Verified' &&
                  rec.property &&
                  ['Available', 'Under Offer'].includes(rec.property.availability)
              );

              return (
                <article
                  key={rec.key}
                  className="rounded-2xl bg-[#040d0a] border border-emerald-900/70 p-5 flex flex-col xl:flex-row justify-between gap-5"
                >
                  <div className="flex flex-col sm:flex-row gap-4 flex-1 min-w-0">
                    <div className="w-full sm:w-32 h-24 rounded-xl overflow-hidden bg-[#071611] border border-emerald-900/70 shrink-0">
                      {thumb && !thumbBroken ? (
                        <img
                          src={thumb}
                          alt={rec.propertyName}
                          onError={() =>
                            setBrokenThumbs((prev) => ({ ...prev, [rec.key]: thumb }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-amber-400/50">
                          <Building className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-base text-white truncate">{rec.propertyName}</h3>
                        <StatusBadge status={rec.purchaseStatus} className="text-[10px] py-0.5" />
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 font-semibold">
                          {rec.method === 'online_payment' ? 'Pay Online (Razorpay)' : 'Request to Purchase'}
                        </span>
                        {rec.paymentEnvironment && (
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 font-bold">
                            {rec.paymentEnvironment} mode
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <User className="w-3.5 h-3.5 text-amber-400" />
                          {rec.buyerName} ({rec.buyerEmail})
                        </span>
                        <span className="text-slate-400">Owner: {rec.ownerName}</span>
                        <span className="text-slate-500">{formatDate(rec.createdAt)}</span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
                        <div>
                          <span className="text-[10px] uppercase text-slate-500 font-bold block">Amount</span>
                          <span className="font-extrabold text-amber-300">
                            {formatCurrency(rec.amount, rec.currency)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-500 font-bold block">Request Status</span>
                          <div className="mt-0.5">
                            <StatusBadge status={rec.requestStatus} className="text-[10px] py-0.5" />
                          </div>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-500 font-bold block">Payment Status</span>
                          <div className="mt-0.5">
                            <StatusBadge status={rec.paymentStatus} className="text-[10px] py-0.5" />
                          </div>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-500 font-bold block">Transaction / Order</span>
                          <span className="font-mono text-[11px] text-white break-all">
                            {rec.transactionId || rec.gatewayOrderId || '—'}
                          </span>
                        </div>
                      </div>

                      {rec.buyerNotes && (
                        <p className="text-xs text-slate-300 bg-[#071611] border border-emerald-900/60 rounded-xl p-2.5">
                          Buyer note: &ldquo;{rec.buyerNotes}&rdquo;
                        </p>
                      )}
                      {rec.decisionNotes && (
                        <p className="text-xs text-emerald-300">
                          Decision ({rec.reviewerRole || 'reviewer'}): {rec.decisionNotes}
                        </p>
                      )}
                      {rec.failureReason && (
                        <p className="text-xs text-rose-300">Failure reason: {rec.failureReason}</p>
                      )}
                      {rec.refundId && (
                        <p className="text-xs text-purple-300 font-mono">
                          Refund ID: {rec.refundId} {rec.refundReason ? `(${rec.refundReason})` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  {(canReviewRequest || canVerifySettlement || canFinalizeSale || canRefund) && (
                    <div className="flex flex-col gap-2.5 xl:w-72 shrink-0 justify-center">
                      {canReviewRequest && (
                        <>
                          <input
                            type="text"
                            value={decisionNotes[rec.requestId] || ''}
                            onChange={(e) =>
                              setDecisionNotes((prev) => ({
                                ...prev,
                                [rec.requestId]: e.target.value,
                              }))
                            }
                            placeholder="Admin approval/rejection note..."
                            className="w-full px-3 py-2 rounded-xl bg-[#071611] border border-emerald-900/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busyId === rec.requestId}
                              onClick={() => handleReview(rec.requestId, 'Approved')}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === rec.requestId}
                              onClick={() => handleReview(rec.requestId, 'Rejected')}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-950 hover:bg-rose-900 text-rose-200 border border-rose-500/30 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </div>
                        </>
                      )}

                      {canVerifySettlement && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettlementTarget(rec);
                            setSettlementMethod('bank_transfer');
                            setSettlementReference('');
                            setSettlementNotes('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/40 text-xs font-bold cursor-pointer"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Verify Settlement Evidence</span>
                        </button>
                      )}

                      {canFinalizeSale && (
                        <button
                          type="button"
                          onClick={() => {
                            setFinalizeTarget(rec);
                            setClosingNotes('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 text-xs font-extrabold cursor-pointer shadow-md"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>Finalize Sale &amp; Mark Sold</span>
                        </button>
                      )}

                      {canRefund && (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundTarget(rec);
                            setRefundReason('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-purple-950/70 hover:bg-purple-900 text-purple-200 border border-purple-500/40 text-xs font-bold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Issue Razorpay Refund</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Verify Offline Settlement Evidence Modal */}
      {settlementTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <form
            onSubmit={handleSettlementSubmit}
            className="w-full max-w-md rounded-3xl bg-[#071611] border border-sky-400/40 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-sky-400" />
              <span>Record Verified Settlement Evidence</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Approved Purchase Requests cannot be finalized until verified payment or audited settlement
              funds of <strong className="text-amber-300">{formatCurrency(settlementTarget.amount, settlementTarget.currency)}</strong>{' '}
              are confirmed for <strong>{settlementTarget.propertyName}</strong>.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Settlement Method *
              </label>
              <select
                value={settlementMethod}
                onChange={(e) => setSettlementMethod(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="bank_transfer">Bank Transfer (NEFT / RTGS / IMPS)</option>
                <option value="escrow">Verified Escrow Account Receipt</option>
                <option value="mortgage_disbursement">Bank Loan / Mortgage Disbursement</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                UTR / Wire / Escrow Reference Number *
              </label>
              <input
                type="text"
                value={settlementReference}
                onChange={(e) => setSettlementReference(e.target.value)}
                required
                minLength={6}
                placeholder="e.g. UTR-HDFC-9948271625"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Verification Notes (Optional)
              </label>
              <input
                type="text"
                value={settlementNotes}
                onChange={(e) => setSettlementNotes(e.target.value)}
                placeholder="e.g. Bank statement & escrow confirmation checked"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSettlementTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={verifyingSettlement}
                className="px-5 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-50"
              >
                {verifyingSettlement ? 'Verifying...' : 'Mark Settlement Verified'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Finalize Property Sale Modal (Stage 3 Atomic Closing) */}
      {finalizeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <form
            onSubmit={handleFinalizeSubmit}
            className="w-full max-w-md rounded-3xl bg-[#071611] border border-amber-400/50 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              <span>Finalize Legal Sale &amp; Mark Sold</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              This atomically locks <strong>{finalizeTarget.propertyName}</strong>, verifies availability,
              marks the property <strong className="text-rose-300">Sold</strong>, and notifies both{' '}
              <strong>{finalizeTarget.buyerName}</strong> and the Property Owner.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Closing / Conveyancing Notes (Optional)
              </label>
              <input
                type="text"
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="e.g. Deed executed and escrow settlement verified"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setFinalizeTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={finalizing}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-50"
              >
                {finalizing ? 'Finalizing...' : 'Confirm Final Sale'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Refund Confirmation Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <form
            onSubmit={handleRefundSubmit}
            className="w-full max-w-md rounded-3xl bg-[#071611] border border-emerald-800/80 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-purple-400" />
              <span>Authorize Razorpay Refund</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              This will trigger a server-side refund of{' '}
              <strong className="text-amber-300">
                {formatCurrency(refundTarget.amount, refundTarget.currency)}
              </strong>{' '}
              for <strong>{refundTarget.propertyName}</strong> (Payment ID:{' '}
              <span className="font-mono">{refundTarget.gatewayPaymentId}</span>).
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Refund Reason *
              </label>
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                required
                placeholder="e.g. Mutual cancellation during escrow inspection"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={refunding}
                className="px-5 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 text-slate-950 font-extrabold text-xs cursor-pointer disabled:opacity-50"
              >
                {refunding ? 'Processing Refund...' : 'Confirm Refund'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
