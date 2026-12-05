import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { dataService } from '../../services/dataService';
import { getSupabaseClient } from '../../services/supabaseClient';
import { PropertyDetailsModal } from '../properties/PropertyDetailsModal';
import { BookingModal } from '../bookings/BookingModal';
import { StatusBadge, TypeBadge } from '../common/Badge';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import {
  User,
  Heart,
  Calendar,
  Clock,
  Phone,
  Mail,
  MapPin,
  Building,
  Building2,
  LogOut,
  CheckCircle2,
  Sparkles,
  Search,
  BedDouble,
  Bath,
  Ruler,
  Eye,
  CalendarPlus,
  Save,
  Loader2,
  ShoppingBag,
  Bell,
  CheckCheck,
  CreditCard,
  XCircle,
} from 'lucide-react';

export const CustomerDashboard = () => {
  const {
    currentUser,
    setCurrentUser,
    logout,
    properties = [],
    bookings = [],
    purchaseRequests = [],
    purchases = [],
    payments = [],
    notifications = [],
    unreadNotificationsCount = 0,
    deleteBooking,
    cancelPurchaseRequest,
    markNotificationRead,
    markAllNotificationsRead,
    setSelectedProperty,
    setBookingProperty,
    setPurchaseProperty,
    addToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState('browse'); // 'browse' | 'purchases' | 'bookings' | 'favorites' | 'profile'
  const [showNotifications, setShowNotifications] = useState(false);
  const [purchaseFilter, setPurchaseFilter] = useState('All');
  const [cancellingReqId, setCancellingReqId] = useState(null);

  // Browse & Search filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [budgetFilter, setBudgetFilter] = useState('All');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('All');

  // Supabase-persisted Favourites state
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [favoritesLoading, setFavoritesLoading] = useState(true);
  const [togglingFavId, setTogglingFavId] = useState(null);

  // Cancelling & broken-image tracking state
  const [cancellingId, setCancellingId] = useState(null);
  const [failedImages, setFailedImages] = useState({});

  // Buyer profile state
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileData, setProfileData] = useState({
    name: currentUser?.name || '',
    phone: currentUser?.phone || '',
    address: currentUser?.address || '',
    budget_range: currentUser?.budget_range || '$1M - $3M',
  });

  useEffect(() => {
    setProfileData({
      name: currentUser?.name || '',
      phone: currentUser?.phone || '',
      address: currentUser?.address || '',
      budget_range: currentUser?.budget_range || '$1M - $3M',
    });
  }, [currentUser]);

  // Load buyer favourites from Supabase customer_favorites table
  const loadFavorites = useCallback(async () => {
    if (!currentUser?.id) {
      setFavoriteIds([]);
      setFavoritesLoading(false);
      return;
    }
    setFavoritesLoading(true);
    try {
      const ids = await dataService.getCustomerFavorites(currentUser);
      setFavoriteIds(ids);
    } catch (err) {
      console.warn('Could not load buyer favourites from Supabase:', err.message);
      setFavoriteIds([]);
    } finally {
      setFavoritesLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadFavorites();
  }, [loadFavorites]);

  const handleToggleFavorite = async (propId) => {
    if (!currentUser?.id || togglingFavId === propId) return;
    const isFav = favoriteIds.includes(propId);
    setTogglingFavId(propId);
    try {
      const updated = await dataService.toggleCustomerFavorite(currentUser, propId, isFav);
      setFavoriteIds(updated);
      addToast({
        type: 'info',
        title: 'Favourites Updated',
        message: !isFav
          ? 'Property saved to your Supabase favourites.'
          : 'Property removed from your favourites.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Could Not Update Favourites',
        message: err.message || 'Please check your connection and try again.',
      });
    } finally {
      setTogglingFavId(null);
    }
  };

  // Available properties from Supabase
  const availableProperties = useMemo(() => {
    return properties.filter((p) => p.availability === 'Available');
  }, [properties]);

  const filteredBrowseProperties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableProperties.filter((p) => {
      const name = (p.name || '').toLowerCase();
      const loc = (p.location || '').toLowerCase();
      const addr = (p.address || '').toLowerCase();
      const matchesSearch = !q || name.includes(q) || loc.includes(q) || addr.includes(q);
      const matchesType = typeFilter === 'All' || p.type === typeFilter;

      const price = Number(p.price) || 0;
      let matchesBudget = true;
      if (budgetFilter === 'under2m') matchesBudget = price < 2000000;
      else if (budgetFilter === '2m-5m') matchesBudget = price >= 2000000 && price <= 5000000;
      else if (budgetFilter === '5m-10m') matchesBudget = price > 5000000 && price <= 10000000;
      else if (budgetFilter === '10m+') matchesBudget = price > 10000000;

      return matchesSearch && matchesType && matchesBudget;
    });
  }, [availableProperties, searchQuery, typeFilter, budgetFilter]);

  // Strictly filter: ONLY bookings belonging to the logged-in buyer
  const myBookings = useMemo(() => {
    const userEmail = currentUser?.email?.toLowerCase();
    const userId = currentUser?.id;
    return bookings.filter(
      (b) =>
        (userId && b.user_id === userId) ||
        (userEmail && b.customer_email?.toLowerCase() === userEmail)
    );
  }, [bookings, currentUser]);

  const filteredMyBookings = useMemo(() => {
    if (bookingStatusFilter === 'All') return myBookings;
    return myBookings.filter((b) => b.status === bookingStatusFilter);
  }, [myBookings, bookingStatusFilter]);

  const confirmedVisitsCount = useMemo(
    () => myBookings.filter((b) => b.status === 'Approved').length,
    [myBookings]
  );

  // Strictly filter Buyer's own notifications
  const myNotifications = useMemo(() => {
    const uid = currentUser?.id;
    return notifications.filter((n) => !uid || n.user_id === uid);
  }, [notifications, currentUser]);

  // Unified My Purchases items strictly belonging to the logged-in buyer
  const myPurchasesList = useMemo(() => {
    const uid = currentUser?.id;
    const email = currentUser?.email?.toLowerCase();
    const requestById = new Map(purchaseRequests.map((r) => [r.id, r]));
    const paymentById = new Map(payments.map((p) => [p.id, p]));
    const propertyById = new Map(properties.map((p) => [String(p.id), p]));

    const ownedPurchases = purchases.filter(
      (pur) =>
        (uid && pur.user_id === uid) ||
        (email && pur.buyer_email?.toLowerCase() === email)
    );

    const normalized = ownedPurchases.map((pur) => {
      const prop = propertyById.get(String(pur.property_id)) || null;
      const req = pur.purchase_request_id ? requestById.get(pur.purchase_request_id) : null;
      const pay = pur.payment_id ? paymentById.get(pur.payment_id) : null;
      return {
        id: pur.id,
        property_id: pur.property_id,
        property: prop,
        property_name: pur.property_name || prop?.name || 'Luxury Property',
        property_location: pur.property_location || prop?.location || '-',
        property_image: pur.property_image || prop?.image || null,
        amount: pay?.amount ?? req?.offer_price ?? pur.amount ?? prop?.price ?? 0,
        currency: pay?.currency || pur.currency || 'INR',
        purchase_method:
          pur.purchase_method === 'online_payment' || Boolean(pay)
            ? 'Pay Online (Razorpay)'
            : 'Request to Purchase',
        raw_method: pur.purchase_method,
        request_status: req?.status || pur.request_status || 'Not Required',
        payment_status: pay?.status || pur.payment_status || 'Not Required',
        purchase_status: pur.purchase_status || 'Pending',
        transaction_id: pay?.gateway_payment_id || pay?.transaction_id || pur.transaction_id || null,
        created_at: pur.created_at,
        purchase_request_id: pur.purchase_request_id,
        decision_notes: req?.decision_notes || null,
        failure_reason: pay?.failure_reason || null,
      };
    });

    // Fallback: include any request/payment not yet linked in purchases
    const coveredReqIds = new Set(normalized.map((i) => i.purchase_request_id).filter(Boolean));
    purchaseRequests
      .filter((r) => !coveredReqIds.has(r.id) && ((uid && r.user_id === uid) || (email && r.buyer_email?.toLowerCase() === email)))
      .forEach((req) => {
        const prop = propertyById.get(String(req.property_id)) || null;
        normalized.push({
          id: `req-${req.id}`,
          property_id: req.property_id,
          property: prop,
          property_name: req.property_name || prop?.name || 'Luxury Property',
          property_location: req.property_location || prop?.location || '-',
          property_image: prop?.image || null,
          amount: req.offer_price || req.listed_price || prop?.price || 0,
          currency: req.currency || 'INR',
          purchase_method: 'Request to Purchase',
          raw_method: 'request_to_purchase',
          request_status: req.status,
          payment_status: 'Not Required',
          purchase_status: req.status,
          transaction_id: null,
          created_at: req.created_at,
          purchase_request_id: req.id,
          decision_notes: req.decision_notes || null,
          failure_reason: null,
        });
      });

    return normalized.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [purchases, purchaseRequests, payments, properties, currentUser]);

  const filteredMyPurchases = useMemo(() => {
    if (purchaseFilter === 'All') return myPurchasesList;
    if (purchaseFilter === 'Requests') return myPurchasesList.filter((i) => i.raw_method === 'request_to_purchase');
    if (purchaseFilter === 'Online') return myPurchasesList.filter((i) => i.raw_method === 'online_payment' || i.payment_status !== 'Not Required');
    if (purchaseFilter === 'Completed') {
      return myPurchasesList.filter((i) =>
        ['Payment Verified', 'Sale Finalized', 'Completed'].includes(i.purchase_status)
      );
    }
    return myPurchasesList.filter((i) => i.purchase_status === purchaseFilter || i.payment_status === purchaseFilter);
  }, [myPurchasesList, purchaseFilter]);

  const handleCancelRequest = async (reqId) => {
    if (!reqId || cancellingReqId) return;
    if (!window.confirm('Cancel this pending purchase request?')) return;
    setCancellingReqId(reqId);
    try {
      await cancelPurchaseRequest(reqId);
    } finally {
      setCancellingReqId(null);
    }
  };

  // Strictly filter: ONLY favourite properties linked to the logged-in buyer
  const myFavoriteProperties = useMemo(() => {
    return properties.filter((p) => favoriteIds.includes(p.id));
  }, [properties, favoriteIds]);

  const handleCancelBooking = async (booking) => {
    // Only Pending bookings may be requested for cancellation under existing rules
    if (booking.status !== 'Pending') return;
    if (!window.confirm('Cancel this pending property visit request?')) return;

    setCancellingId(booking.id);
    try {
      await deleteBooking(booking.id);
    } catch (err) {
      addToast({
        type: 'warning',
        title: 'Cancellation Restricted',
        message:
          err?.message ||
          'Current booking security rules only allow an administrator to remove submitted bookings.',
      });
    } finally {
      setCancellingId(null);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!currentUser?.id) return;
    setProfileSaving(true);

    const cleanProfile = {
      name: profileData.name.trim(),
      phone: profileData.phone.trim(),
      address: profileData.address.trim(),
      budget_range: profileData.budget_range,
    };

    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        throw new Error('Supabase is not configured.');
      }

      const { error: profileErr } = await supabase
        .from('profiles')
        .update(cleanProfile)
        .eq('id', currentUser.id);

      if (profileErr) throw profileErr;

      // Also sync the buyer's own customers record if it exists (allowed by RLS)
      await supabase
        .from('customers')
        .update({
          name: cleanProfile.name,
          phone: cleanProfile.phone || 'Not provided',
          address: cleanProfile.address,
          budget_range: cleanProfile.budget_range,
        })
        .eq('user_id', currentUser.id);

      setCurrentUser({
        ...currentUser,
        ...cleanProfile,
      });

      addToast({
        type: 'success',
        title: 'Buyer Profile Saved',
        message: 'Your Buyer Profile has been updated in Supabase.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.message || 'Could not save your profile changes.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const tabs = [
    { id: 'browse', label: `Browse Properties (${availableProperties.length})`, icon: Search },
    { id: 'purchases', label: `My Purchases (${myPurchasesList.length})`, icon: ShoppingBag },
    { id: 'bookings', label: `My Bookings (${myBookings.length})`, icon: Calendar },
    { id: 'favorites', label: `Saved Favourites (${myFavoriteProperties.length})`, icon: Heart },
    { id: 'profile', label: 'Buyer Profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#060f0c] text-white">
      {/* Buyer Dashboard Header */}
      <header className="border-b border-emerald-900/60 bg-[#04110d]/95 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <img
                src={
                  currentUser?.avatar ||
                  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'
                }
                alt={currentUser?.name || 'Buyer'}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-amber-400/50 shadow-lg"
              />
              <span className="absolute -bottom-1 -right-1 p-1 rounded-full bg-[#04110d] text-emerald-400 border border-emerald-500/40">
                <Sparkles className="w-3 h-3" />
              </span>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-amber-400" />
                <span className="text-[11px] uppercase font-bold tracking-[0.2em] text-emerald-400">
                  LUXE ESTATE • Buyer Dashboard
                </span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5 tracking-tight">
                Welcome, {currentUser?.name || 'Buyer'}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 mt-0.5">
                <span className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-amber-400" />
                  {currentUser?.email}
                </span>
                {currentUser?.phone && (
                  <span className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-400" />
                    {currentUser.phone}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto relative">
            <button
              type="button"
              onClick={() => setShowNotifications((prev) => !prev)}
              className="relative px-3.5 py-2.5 bg-[#081b15] hover:border-amber-400/50 border border-emerald-900/70 text-slate-200 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadNotificationsCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-amber-400 text-slate-950">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              onClick={logout}
              className="px-4 py-2.5 bg-rose-950/50 hover:bg-rose-900/70 border border-rose-500/30 text-rose-300 text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>

            {showNotifications && (
              <div className="absolute right-0 top-13 w-80 sm:w-96 rounded-2xl bg-[#071611] border border-emerald-800/80 shadow-2xl z-50 overflow-hidden">
                <div className="px-4 py-3 bg-[#040e0b] border-b border-emerald-900/60 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Purchase &amp; Payment Alerts
                  </span>
                  {unreadNotificationsCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-emerald-950/70">
                  {myNotifications.length === 0 ? (
                    <p className="p-5 text-xs text-slate-400 text-center">
                      No purchase or payment notifications yet.
                    </p>
                  ) : (
                    myNotifications.slice(0, 12).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => !n.is_read && markNotificationRead(n.id)}
                        className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                          n.is_read ? 'opacity-70 hover:bg-emerald-950/30' : 'bg-emerald-950/40 hover:bg-emerald-950/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{n.title}</span>
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">{n.message}</p>
                        <span className="text-[10px] text-slate-500 mt-1 block">
                          {formatDate(n.created_at)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* 1. Dashboard Summary Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('browse')}
            className="text-left p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center mb-3">
              <Building className="w-5 h-5" />
            </div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block">
              Available Properties
            </span>
            <div className="text-3xl font-black text-white mt-1">
              {availableProperties.length}
            </div>
            <span className="text-xs text-emerald-400 mt-1 block">Ready for private viewing</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bookings')}
            className="text-left p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-3">
              <Calendar className="w-5 h-5" />
            </div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block">
              My Bookings
            </span>
            <div className="text-3xl font-black text-white mt-1">{myBookings.length}</div>
            <span className="text-xs text-slate-400 mt-1 block">Your tour requests</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('purchases')}
            className="text-left p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center mb-3">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block">
              My Purchases
            </span>
            <div className="text-3xl font-black text-amber-300 mt-1">{myPurchasesList.length}</div>
            <span className="text-xs text-emerald-400 mt-1 block">
              Requests &amp; Razorpay orders ({confirmedVisitsCount} visits approved)
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('favorites')}
            className="text-left p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-400 flex items-center justify-center mb-3">
              <Heart className="w-5 h-5" />
            </div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block">
              Saved Favourites
            </span>
            <div className="text-3xl font-black text-white mt-1">
              {favoritesLoading ? '...' : myFavoriteProperties.length}
            </div>
            <span className="text-xs text-slate-400 mt-1 block">Synced to your account</span>
          </button>
        </section>

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap gap-2.5 border-b border-emerald-900/60 pb-4">
          {tabs.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 shadow-lg'
                    : 'bg-[#081b15] text-slate-300 border border-emerald-900/70 hover:border-amber-400/40 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* 2. TAB 1: Browse Properties */}
        {activeTab === 'browse' && (
          <section className="space-y-6">
            <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by property name or location..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                <option value="All">All Property Types</option>
                <option value="Villa">Villa</option>
                <option value="Apartment">Apartment</option>
                <option value="House">House</option>
                <option value="Commercial">Commercial</option>
              </select>

              <select
                value={budgetFilter}
                onChange={(e) => setBudgetFilter(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                <option value="All">Any Price Range</option>
                <option value="under2m">Under $2M</option>
                <option value="2m-5m">$2M - $5M</option>
                <option value="5m-10m">$5M - $10M</option>
                <option value="10m+">$10M+</option>
              </select>
            </div>

            {filteredBrowseProperties.length === 0 ? (
              <div className="bg-slate-900 rounded-3xl p-12 text-center border border-slate-800">
                <Building className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white">No available properties found</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Try adjusting your search keywords, property type, or price range.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredBrowseProperties.map((prop) => {
                  const isFav = favoriteIds.includes(prop.id);
                  const isToggling = togglingFavId === prop.id;
                  const propImg = getPrimaryPropertyImage(prop);
                  const imgBroken = propImg && failedImages[prop.id] === propImg;
                  return (
                    <article
                      key={prop.id}
                      className="rounded-3xl luxury-card hover:border-amber-400/50 transition-all overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="relative aspect-[16/10] bg-[#040d0a]">
                          {propImg && !imgBroken ? (
                            <img
                              src={propImg}
                              alt={prop.name}
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [prop.id]: propImg }))
                              }
                              className="w-full h-full object-cover cursor-pointer"
                              onClick={() => setSelectedProperty(prop)}
                            />
                          ) : (
                            <div
                              onClick={() => setSelectedProperty(prop)}
                              className="w-full h-full flex flex-col items-center justify-center text-slate-400 cursor-pointer"
                            >
                              <Building className="w-8 h-8 text-amber-400/50 mb-1" />
                              <span className="text-[11px] font-semibold">
                                Image Unavailable
                              </span>
                            </div>
                          )}
                          <div className="absolute top-3 left-3 flex items-center gap-1.5">
                            <TypeBadge type={prop.type} className="bg-white/95" />
                            <StatusBadge status={prop.availability} />
                          </div>
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleFavorite(prop.id)}
                            className="absolute top-3 right-3 p-2 rounded-full bg-slate-950/75 text-white hover:scale-110 transition-transform cursor-pointer disabled:opacity-50"
                            title={isFav ? 'Remove from favourites' : 'Save to favourites'}
                          >
                            {isToggling ? (
                              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                            ) : (
                              <Heart
                                className={`w-4 h-4 ${
                                  isFav ? 'fill-rose-500 text-rose-500' : 'text-white'
                                }`}
                              />
                            )}
                          </button>
                        </div>

                        <div className="p-5">
                          <h3
                            onClick={() => setSelectedProperty(prop)}
                            className="text-lg font-bold text-white hover:text-amber-400 cursor-pointer line-clamp-1"
                          >
                            {prop.name}
                          </h3>
                          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{prop.location}</span>
                          </p>
                          <div className="mt-3 text-2xl font-black text-amber-400">
                            {formatCurrency(prop.price)}
                          </div>
                          {prop.description && (
                            <p className="text-xs text-slate-400 mt-2 line-clamp-2">
                              {prop.description}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 mt-4 pt-3 border-t border-slate-800">
                            <span className="flex items-center gap-1">
                              <BedDouble className="w-3.5 h-3.5 text-emerald-400" />
                              {prop.bedrooms || 0} Beds
                            </span>
                            <span className="flex items-center gap-1">
                              <Bath className="w-3.5 h-3.5 text-emerald-400" />
                              {prop.bathrooms || 0} Baths
                            </span>
                            <span className="flex items-center gap-1">
                              <Ruler className="w-3.5 h-3.5 text-emerald-400" />
                              {prop.area_sqft || 0} sq.ft.
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="px-5 pb-5 space-y-2.5">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setSelectedProperty(prop)}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Details</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setBookingProperty(prop)}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-emerald-900/70 border border-emerald-800/60 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>Book Visit</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPurchaseProperty(prop)}
                          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/15 cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Buy Now</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 3. TAB 2: My Purchases */}
        {activeTab === 'purchases' && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">My Purchases &amp; Acquisition Requests</h2>
                <p className="text-xs text-slate-400">
                  Track your Purchase Requests, Razorpay Test Mode transactions, and receipts.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {['All', 'Requests', 'Online', 'Pending', 'Approved', 'Completed', 'Failed'].map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setPurchaseFilter(status)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      purchaseFilter === status
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#081b15] text-slate-300 border border-emerald-900/60 hover:border-amber-400/40'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {filteredMyPurchases.length === 0 ? (
              <div className="bg-[#071611] rounded-3xl p-12 text-center border border-emerald-900/60">
                <ShoppingBag className="w-12 h-12 text-amber-400/40 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white">No purchases or requests found</h3>
                <p className="text-xs text-slate-400 mt-1 mb-5">
                  Select &ldquo;Buy Now&rdquo; on any available property to submit a purchase request or pay online.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('browse')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs rounded-xl cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Browse Available Properties</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredMyPurchases.map((item) => {
                  const thumb = getPrimaryPropertyImage(
                    item.property || { image: item.property_image }
                  );
                  const broken = thumb && failedImages[`pur-${item.id}`] === thumb;
                  const isClosedOrSettled = [
                    'Payment Verified',
                    'Sale Finalized',
                    'Completed',
                    'Conflict - Refund Required',
                    'Refunded',
                  ].includes(item.purchase_status);
                  const canPayApproved =
                    item.property &&
                    item.property.availability === 'Available' &&
                    item.request_status === 'Approved' &&
                    !isClosedOrSettled &&
                    !['Verified', 'Completed', 'Captured', 'Authorized', 'Refund_Required', 'Refund_Pending', 'Refunded'].includes(
                      item.payment_status
                    );
                  const canRetryFailed =
                    item.property &&
                    item.property.availability === 'Available' &&
                    !isClosedOrSettled &&
                    ['Failed', 'Expired'].includes(item.payment_status);

                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl luxury-card p-5 flex flex-col lg:flex-row gap-5 justify-between"
                    >
                      <div className="flex flex-col sm:flex-row gap-4 flex-1 min-w-0">
                        <div className="w-full sm:w-36 h-24 rounded-xl overflow-hidden bg-[#040d0a] border border-emerald-900/70 shrink-0">
                          {thumb && !broken ? (
                            <img
                              src={thumb}
                              alt={item.property_name}
                              onError={() =>
                                setFailedImages((prev) => ({
                                  ...prev,
                                  [`pur-${item.id}`]: thumb,
                                }))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                              <Building className="w-6 h-6 text-amber-400/50 mb-1" />
                              <span className="text-[10px]">No Image</span>
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-white truncate">
                              {item.property_name}
                            </h3>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 font-semibold">
                              {item.purchase_method}
                            </span>
                          </div>

                          <p className="text-xs text-slate-400 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{item.property_location}</span>
                          </p>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
                            <div>
                              <span className="text-[10px] uppercase text-slate-500 font-bold block">
                                Price
                              </span>
                              <span className="font-extrabold text-amber-300">
                                {formatCurrency(item.amount, item.currency)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-slate-500 font-bold block">
                                Request Status
                              </span>
                              <div className="mt-0.5">
                                <StatusBadge status={item.request_status} className="text-[10px] py-0.5" />
                              </div>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-slate-500 font-bold block">
                                Payment Status
                              </span>
                              <div className="mt-0.5">
                                <StatusBadge status={item.payment_status} className="text-[10px] py-0.5" />
                              </div>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-slate-500 font-bold block">
                                Date
                              </span>
                              <span className="text-slate-300 font-medium">
                                {formatDate(item.created_at)}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400 pt-1">
                            <span>
                              Transaction ID:{' '}
                              <span className="font-mono text-white">
                                {item.transaction_id || '—'}
                              </span>
                            </span>
                            {item.decision_notes && (
                              <span className="text-emerald-300">
                                Note: &ldquo;{item.decision_notes}&rdquo;
                              </span>
                            )}
                            {item.failure_reason && (
                              <span className="text-rose-300">
                                Failure: {item.failure_reason}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-row lg:flex-col justify-end gap-2 shrink-0">
                        {item.request_status === 'Pending' && item.purchase_request_id && (
                          <button
                            type="button"
                            disabled={cancellingReqId === item.purchase_request_id}
                            onClick={() => handleCancelRequest(item.purchase_request_id)}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900 text-rose-200 border border-rose-500/30 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>
                              {cancellingReqId === item.purchase_request_id ? 'Cancelling...' : 'Cancel Request'}
                            </span>
                          </button>
                        )}
                        {(canPayApproved || canRetryFailed) && (
                          <button
                            type="button"
                            onClick={() =>
                              setPurchaseProperty({
                                property: item.property,
                                initialMethod: 'online',
                                purchaseRequestId: item.purchase_request_id || null,
                              })
                            }
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>{canRetryFailed ? 'Retry Online Payment' : 'Pay Online Now'}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 4. TAB 3: My Bookings */}
        {activeTab === 'bookings' && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-white">My Property Visit Bookings</h2>
              <div className="flex flex-wrap gap-2">
                {['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setBookingStatusFilter(st)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                      bookingStatusFilter === st
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredMyBookings.length === 0 ? (
              <div className="bg-slate-900 rounded-3xl p-12 text-center border border-slate-800">
                <Calendar className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white">No bookings found</h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  Browse available properties and click "Book Visit" to schedule a private viewing.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('browse')}
                  className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-bold cursor-pointer"
                >
                  <span>Browse Available Properties</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredMyBookings.map((b) => {
                  const prop = properties.find((p) => p.id === b.property_id);
                  const bookingPropImg = prop ? getPrimaryPropertyImage(prop) : null;
                  const bookingImgBroken = bookingPropImg && failedImages[prop?.id] === bookingPropImg;

                  return (
                    <article
                      key={b.id}
                      className="p-5 sm:p-6 rounded-3xl luxury-card flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        {bookingPropImg && !bookingImgBroken ? (
                          <img
                            src={bookingPropImg}
                            alt={prop.name}
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [prop.id]: bookingPropImg }))
                            }
                            className="w-20 h-20 rounded-2xl object-cover shrink-0 border border-slate-700 cursor-pointer"
                            onClick={() => setSelectedProperty(prop)}
                          />
                        ) : (
                          <div className="w-20 h-20 rounded-2xl bg-slate-800 flex items-center justify-center shrink-0">
                            <Building className="w-6 h-6 text-slate-500" />
                          </div>
                        )}

                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-mono font-bold text-slate-400">
                              REF: {String(b.id).toUpperCase()}
                            </span>
                            <StatusBadge status={b.status} />
                          </div>

                          <h3
                            onClick={() => prop && setSelectedProperty(prop)}
                            className="text-base font-bold text-white hover:text-amber-400 cursor-pointer truncate"
                          >
                            {prop ? prop.name : `Property #${b.property_id}`}
                          </h3>

                          {prop?.location && (
                            <p className="text-xs text-slate-400 flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                              {prop.location}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 pt-1">
                            <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
                              <Calendar className="w-3.5 h-3.5" />
                              {formatDate(b.visit_date)}
                            </span>
                            <span className="text-slate-600">•</span>
                            <span className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-400" />
                              {b.time_slot || b.visit_time}
                            </span>
                          </div>

                          {b.notes && (
                            <p className="text-xs text-slate-300 bg-[#040d0a] border border-emerald-900/60 rounded-xl p-2.5 mt-2">
                              {b.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 border-t lg:border-t-0 border-slate-800 pt-4 lg:pt-0 shrink-0">
                        {prop && (
                          <button
                            type="button"
                            onClick={() => setSelectedProperty(prop)}
                            className="px-3.5 py-2 text-xs font-bold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-xl cursor-pointer"
                          >
                            View Property
                          </button>
                        )}
                        {b.status === 'Pending' && (
                          <button
                            type="button"
                            disabled={cancellingId === b.id}
                            onClick={() => handleCancelBooking(b)}
                            className="px-3.5 py-2 text-xs font-bold text-rose-300 bg-rose-950/60 hover:bg-rose-900 border border-rose-500/30 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                          >
                            {cancellingId === b.id ? 'Cancelling...' : 'Cancel Booking'}
                          </button>
                        )}
                        {b.status === 'Approved' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            Visit Confirmed
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 4. TAB 3: Saved Favourites */}
        {activeTab === 'favorites' && (
          <section className="space-y-6">
            {favoritesLoading ? (
              <div className="bg-slate-900 rounded-3xl p-12 text-center border border-slate-800">
                <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto mb-3" />
                <p className="text-xs text-slate-400">Loading your saved favourites from Supabase...</p>
              </div>
            ) : myFavoriteProperties.length === 0 ? (
              <div className="bg-slate-900 rounded-3xl p-12 text-center border border-slate-800">
                <Heart className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white">No saved favourites yet</h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  Tap the heart icon on any property while browsing to save it to your Supabase account.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('browse')}
                  className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-bold cursor-pointer"
                >
                  <span>Browse Properties</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {myFavoriteProperties.map((prop) => {
                  const isToggling = togglingFavId === prop.id;
                  const favImg = getPrimaryPropertyImage(prop);
                  const favBroken = favImg && failedImages[prop.id] === favImg;
                  return (
                    <article
                      key={prop.id}
                      className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="relative aspect-[16/10] bg-[#040d0a]">
                          {favImg && !favBroken ? (
                            <img
                              src={favImg}
                              alt={prop.name}
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [prop.id]: favImg }))
                              }
                              className="w-full h-full object-cover cursor-pointer"
                              onClick={() => setSelectedProperty(prop)}
                            />
                          ) : (
                            <div
                              onClick={() => setSelectedProperty(prop)}
                              className="w-full h-full flex flex-col items-center justify-center text-slate-400 cursor-pointer"
                            >
                              <Building className="w-8 h-8 text-amber-400/50 mb-1" />
                              <span className="text-[11px] font-semibold">Image Unavailable</span>
                            </div>
                          )}
                          <div className="absolute top-3 left-3 flex items-center gap-1.5">
                            <TypeBadge type={prop.type} className="bg-white/95" />
                            <StatusBadge status={prop.availability} />
                          </div>
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleFavorite(prop.id)}
                            className="absolute top-3 right-3 p-2 rounded-full bg-slate-950/75 text-rose-500 hover:scale-110 transition-transform cursor-pointer disabled:opacity-50"
                            title="Remove from favourites"
                          >
                            {isToggling ? (
                              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                            ) : (
                              <Heart className="w-4 h-4 fill-rose-500" />
                            )}
                          </button>
                        </div>

                        <div className="p-5">
                          <h4
                            onClick={() => setSelectedProperty(prop)}
                            className="text-base font-bold text-white hover:text-amber-400 cursor-pointer line-clamp-1"
                          >
                            {prop.name}
                          </h4>
                          <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                            {prop.location}
                          </p>
                          <div className="mt-3 text-xl font-black text-amber-400">
                            {formatCurrency(prop.price)}
                          </div>
                        </div>
                      </div>

                      <div className="px-5 pb-5 space-y-2.5">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setSelectedProperty(prop)}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            onClick={() => setBookingProperty(prop)}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-emerald-900/70 border border-emerald-800/60 text-emerald-300 text-xs font-bold cursor-pointer"
                          >
                            Book Visit
                          </button>
                        </div>
                        {prop.availability === 'Available' && (
                          <button
                            type="button"
                            onClick={() => setPurchaseProperty(prop)}
                            className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>Buy Now</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 5. TAB 4: My Profile */}
        {activeTab === 'profile' && (
          <section className="max-w-2xl bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-800">
            <h2 className="text-lg font-bold text-white mb-1">
              Buyer Profile & Investment Preferences
            </h2>
            <p className="text-xs text-slate-400 mb-6">
              Updates are saved directly to your authenticated Supabase profile.
            </p>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={profileData.name}
                  onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Registered Email (Read Only)
                </label>
                <input
                  type="email"
                  value={currentUser?.email || ''}
                  disabled
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-800 text-sm bg-slate-950/60 text-slate-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Direct Phone
                  </label>
                  <input
                    type="tel"
                    value={profileData.phone}
                    onChange={(e) => setProfileData({ ...profileData, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                    Target Investment Budget
                  </label>
                  <select
                    value={profileData.budget_range}
                    onChange={(e) =>
                      setProfileData({ ...profileData, budget_range: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
                  >
                    <option value="$1M - $3M">$1M - $3,000,000</option>
                    <option value="$3M - $6M">$3M - $6,000,000</option>
                    <option value="$6M - $12M">$6M - $12,000,000</option>
                    <option value="$12M+">$12M+ Ultra Luxury</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Primary Residence / City
                </label>
                <input
                  type="text"
                  value={profileData.address}
                  onChange={(e) => setProfileData({ ...profileData, address: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="pt-4 border-t border-slate-800 flex justify-end">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{profileSaving ? 'Saving...' : 'Save Profile'}</span>
                </button>
              </div>
            </form>
          </section>
        )}
      </main>

      <PropertyDetailsModal />
      <BookingModal />
    </div>
  );
};
