export const formatCurrency = (amount, currency = 'INR') => {
  const num = Number(amount);
  const normalizedCurrency = String(currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR';
  if (amount === null || amount === undefined || Number.isNaN(num)) {
    return normalizedCurrency === 'INR' ? '₹0' : '$0';
  }
  return new Intl.NumberFormat(normalizedCurrency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency: normalizedCurrency,
    maximumFractionDigits: 0,
  }).format(num);
};

export const formatNumber = (num) => {
  if (num === null || num === undefined || isNaN(num)) return '0';
  return new Intl.NumberFormat('en-US').format(num);
};

export const formatDate = (dateStr) => {
  if (!dateStr) return 'N/A';
  try {
    const d = new Date(dateStr);
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return dateStr;
  }
};

export const generateId = (prefix = 'item') => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substr(2, 5)}`;
};

export const getStatusBadgeColor = (status) => {
  switch (status?.toLowerCase()) {
    case 'available':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'under offer':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'sold':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'rented':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'pending':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'approved':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'rejected':
    case 'cancelled':
    case 'failed':
    case 'expired':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'refund_required':
    case 'conflict - refund required':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    case 'completed':
    case 'verified':
    case 'captured':
    case 'payment verified':
    case 'sale finalized':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'payment pending':
    case 'authorized':
    case 'refund_pending':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'refunded':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'not required':
    case 'demo_completed':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

export const getTypeBadgeColor = (type) => {
  switch (type?.toLowerCase()) {
    case 'villa':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'apartment':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'house':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'commercial':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};
