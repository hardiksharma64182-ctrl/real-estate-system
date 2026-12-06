import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getSupabaseClient } from '../../services/supabaseClient';
import { dataService } from '../../services/dataService';
import { getPrimaryPropertyImage, getPropertyImages, isKnownNonImagePageUrl, resolvePropertyImageUrl } from '../../utils/propertyImages';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { StatusBadge, TypeBadge } from '../common/Badge';
import { OpenStreetMapLocationPicker } from './OpenStreetMapLocationPicker';
import {
  Home,
  Plus,
  Pencil,
  Trash2,
  CalendarDays,
  User,
  LogOut,
  CheckCircle,
  XCircle,
  Clock,
  Save,
  X,
  MapPin,
  BedDouble,
  Bath,
  Ruler,
  ImageOff,
  Building2,
  TrendingUp,
  Search,
  DollarSign,
  Phone,
  Mail,
  AlertTriangle,
  ShoppingBag,
  FileCheck2,
} from 'lucide-react';

const initialForm = {
  name: '',
  location: '',
  address: '',
  latitude: '',
  longitude: '',
  type: 'Apartment',
  price: '',
  availability: 'Available',
  bedrooms: 0,
  bathrooms: 1,
  area_sqft: '',
  image: '',
  images: [],
  description: '',
};

const PROPERTY_TYPES = ['Apartment', 'House', 'Villa', 'Commercial'];
const AVAILABILITY_OPTIONS = ['Available', 'Under Offer', 'Sold', 'Rented'];

export const OwnerDashboard = () => {
  const {
    currentUser,
    logout,
    properties = [],
    bookings = [],
    purchaseRequests = [],
    purchases = [],
    addProperty,
    updateProperty,
    deleteProperty,
    updateBookingStatus,
    reviewPurchaseRequest,
    setCurrentUser,
    addToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState('properties');
  const [propertySearch, setPropertySearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('All');
  const [bookingFilter, setBookingFilter] = useState('All');
  const [purchaseReqFilter, setPurchaseReqFilter] = useState('All');
  const [decisionNotesMap, setDecisionNotesMap] = useState({});
  const [reviewingReqId, setReviewingReqId] = useState(null);

  // Full Add / Edit modal state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewFailedUrl, setPreviewFailedUrl] = useState(null);
  const [cardFailedImages, setCardFailedImages] = useState({});

  // Inline Quick Price & Availability editor state
  const [quickEditId, setQuickEditId] = useState(null);
  const [quickPrice, setQuickPrice] = useState('');
  const [quickAvailability, setQuickAvailability] = useState('Available');
  const [quickSaving, setQuickSaving] = useState(false);

  // Profile state
  const [profileSaving, setProfileSaving] = useState(false);
  const [profile, setProfile] = useState({
    name: currentUser?.name || '',
    phone: currentUser?.phone || '',
    address: currentUser?.address || '',
  });

  const ownerId = currentUser?.owner_id;

  // Strict owner isolation: only properties belonging to this owner
  const myProperties = useMemo(
    () => properties.filter((p) => String(p.owner_id) === String(ownerId)),
    [properties, ownerId]
  );

  const filteredProperties = useMemo(() => {
    const q = propertySearch.trim().toLowerCase();
    return myProperties.filter((p) => {
      const propName = (p.name || p.title || '').toLowerCase();
      const propLoc = (p.location || '').toLowerCase();
      const matchesSearch = !q || propName.includes(q) || propLoc.includes(q);
      const matchesStatus =
        availabilityFilter === 'All' || p.availability === availabilityFilter;
      return matchesSearch && matchesStatus;
    });
  }, [myProperties, propertySearch, availabilityFilter]);

  const propertyIds = useMemo(
    () => new Set(myProperties.map((p) => String(p.id))),
    [myProperties]
  );

  // Strict owner isolation: only bookings for this owner's properties
  const myBookings = useMemo(
    () => bookings.filter((b) => propertyIds.has(String(b.property_id))),
    [bookings, propertyIds]
  );

  const filteredBookings = useMemo(() => {
    if (bookingFilter === 'All') return myBookings;
    return myBookings.filter((b) => b.status === bookingFilter);
  }, [myBookings, bookingFilter]);

  const portfolioValue = useMemo(
    () => myProperties.reduce((sum, p) => sum + (Number(p.price) || 0), 0),
    [myProperties]
  );

  const availableCount = useMemo(
    () => myProperties.filter((p) => p.availability === 'Available').length,
    [myProperties]
  );

  const pendingBookingsCount = useMemo(
    () => myBookings.filter((b) => b.status === 'Pending').length,
    [myBookings]
  );

  // Strict owner isolation: purchase requests & progress ONLY for this owner's properties
  const myPurchaseRequests = useMemo(
    () =>
      purchaseRequests.filter(
        (r) =>
          propertyIds.has(String(r.property_id)) ||
          (ownerId && String(r.owner_id) === String(ownerId))
      ),
    [purchaseRequests, propertyIds, ownerId]
  );

  const filteredPurchaseRequests = useMemo(() => {
    if (purchaseReqFilter === 'All') return myPurchaseRequests;
    return myPurchaseRequests.filter((r) => r.status === purchaseReqFilter);
  }, [myPurchaseRequests, purchaseReqFilter]);

  const purchaseProgressByRequestId = useMemo(() => {
    const map = new Map();
    purchases
      .filter((pur) => propertyIds.has(String(pur.property_id)))
      .forEach((pur) => {
        if (pur.purchase_request_id) map.set(pur.purchase_request_id, pur);
      });
    return map;
  }, [purchases, propertyIds]);

  const myDirectPurchases = useMemo(
    () =>
      purchases.filter(
        (pur) =>
          propertyIds.has(String(pur.property_id)) &&
          !pur.purchase_request_id
      ),
    [purchases, propertyIds]
  );

  const handleReviewPurchaseRequest = async (reqId, status) => {
    if (!reqId || reviewingReqId) return;
    setReviewingReqId(reqId);
    try {
      await reviewPurchaseRequest(reqId, status, decisionNotesMap[reqId] || '');
    } finally {
      setReviewingReqId(null);
    }
  };

  const updateForm = (field, value) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const openAddForm = () => {
    setEditingId(null);
    setForm(initialForm);
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (property) => {
    if (String(property.owner_id) !== String(ownerId)) return;
    setEditingId(property.id);
    setFormError('');
    const existingGallery = getPropertyImages(property);
    setForm({
      name: property.name || property.title || '',
      location: property.location || '',
      address: property.address || '',
      latitude: property.latitude ?? '',
      longitude: property.longitude ?? '',
      type: property.type || property.property_type || 'Apartment',
      price: property.price ?? '',
      availability: property.availability || 'Available',
      bedrooms: property.bedrooms ?? 0,
      bathrooms: property.bathrooms ?? 1,
      area_sqft: property.area_sqft ?? '',
      image: property.image || property.image_url || existingGallery[0] || '',
      images: existingGallery,
      description: property.description || '',
    });
    setShowForm(true);
  };

  const handleMapLocationSelect = (updates) => {
    setForm((prev) => ({
      ...prev,
      ...(updates.latitude !== undefined ? { latitude: updates.latitude } : {}),
      ...(updates.longitude !== undefined ? { longitude: updates.longitude } : {}),
      ...(updates.location !== undefined ? { location: updates.location } : {}),
      ...(updates.address !== undefined ? { address: updates.address } : {}),
    }));
  };

  const handleOwnerImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setFormError('');
    setUploadingImage(true);
    try {
      const uploadedUrls = await dataService.uploadPropertyImages(files, {
        propertyId: editingId || null,
        ownerId,
      });
      setPreviewFailedUrl(null);
      setForm((prev) => {
        const merged = Array.from(
          new Set([...(Array.isArray(prev.images) ? prev.images : []), ...uploadedUrls])
        );
        const keepCurrentCover = prev.image && !isKnownNonImagePageUrl(prev.image);
        return {
          ...prev,
          image: keepCurrentCover ? prev.image : uploadedUrls[0] || prev.image,
          images: merged,
        };
      });
      addToast({
        type: 'success',
        title: 'Images Uploaded',
        message: `${uploadedUrls.length} property photo(s) uploaded to Supabase Storage.`,
      });
    } catch (err) {
      const msg = err?.message || 'Could not upload property image.';
      setFormError(msg);
      addToast({ type: 'error', title: 'Upload Failed', message: msg });
    } finally {
      setUploadingImage(false);
    }
  };

  const handlePropertySave = async (event) => {
    event.preventDefault();
    setFormError('');

    if (!ownerId) {
      const msg = 'Your owner profile is missing a linked owner_id. Ask an admin to link your account first.';
      setFormError(msg);
      addToast({ type: 'error', title: 'Owner Account Not Linked', message: msg });
      return;
    }

    if (!form.name.trim() || !form.location.trim() || !form.address.trim() || !form.price) {
      const msg = 'Please fill in Property Name, City, Full Address, and Price.';
      setFormError(msg);
      addToast({
        type: 'error',
        title: 'Missing Fields',
        message: msg,
      });
      return;
    }

    const numericPrice = Number(form.price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      const msg = 'Price must be a valid positive number.';
      setFormError(msg);
      addToast({ type: 'error', title: 'Invalid Price', message: msg });
      return;
    }

    const hasLat = form.latitude !== '' && form.latitude !== null && form.latitude !== undefined;
    const hasLng = form.longitude !== '' && form.longitude !== null && form.longitude !== undefined;
    if (hasLat !== hasLng) {
      const msg = 'Please provide both Latitude and Longitude, or clear both coordinate fields.';
      setFormError(msg);
      addToast({ type: 'error', title: 'Incomplete Coordinates', message: msg });
      return;
    }

    if (hasLat && hasLng) {
      const latNum = Number(form.latitude);
      const lngNum = Number(form.longitude);
      if (
        !Number.isFinite(latNum) ||
        latNum < -90 ||
        latNum > 90 ||
        !Number.isFinite(lngNum) ||
        lngNum < -180 ||
        lngNum > 180
      ) {
        const msg = 'Latitude must be between -90 and 90, and Longitude between -180 and 180.';
        setFormError(msg);
        addToast({ type: 'error', title: 'Invalid Coordinates', message: msg });
        return;
      }
    }

    setSaving(true);

    const existingEditingProperty = editingId
      ? myProperties.find((p) => String(p.id) === String(editingId))
      : null;

    const primaryImg = form.image.trim() || null;
    const galleryList = Array.from(
      new Set(
        [
          ...(primaryImg && !isKnownNonImagePageUrl(primaryImg) ? [primaryImg] : []),
          ...(Array.isArray(form.images) ? form.images : []),
        ].filter(Boolean)
      )
    );

    const payload = {
      name: form.name.trim(),
      location: form.location.trim(),
      address: form.address.trim(),
      type: form.type,
      price: numericPrice,
      availability: form.availability,
      bedrooms: Math.max(0, Math.round(Number(form.bedrooms || 0))),
      bathrooms: Math.max(0, Math.round(Number(form.bathrooms || 1))),
      area_sqft: Math.max(0, Number(form.area_sqft || 1000)),
      image: primaryImg || galleryList[0] || null,
      images: galleryList,
      description: form.description.trim(),
      amenities: existingEditingProperty?.amenities ?? [],
      featured: Boolean(existingEditingProperty?.featured),
      latitude: hasLat ? Number(form.latitude) : null,
      longitude: hasLng ? Number(form.longitude) : null,
    };

    try {
      if (editingId) {
        await updateProperty(editingId, payload);
      } else {
        await addProperty({
          ...payload,
          owner_id: ownerId,
        });
      }
      setShowForm(false);
      setForm(initialForm);
      setFormError('');
      setEditingId(null);
    } catch (error) {
      console.error('Owner property save failed:', {
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
      });
      const detailText = [error?.code && `[${error.code}]`, error?.message, error?.hint]
        .filter(Boolean)
        .join(' ');
      setFormError(detailText || 'Could not save property. Please check your details and permissions.');
    } finally {
      setSaving(false);
    }
  };

  const startQuickEdit = (property) => {
    if (String(property.owner_id) !== String(ownerId)) return;
    setQuickEditId(property.id);
    setQuickPrice(String(property.price ?? ''));
    setQuickAvailability(property.availability || 'Available');
  };

  const saveQuickEdit = async (property) => {
    if (String(property.owner_id) !== String(ownerId)) return;
    if (!quickPrice || Number(quickPrice) <= 0) {
      addToast({
        type: 'error',
        title: 'Invalid Price',
        message: 'Please enter a valid property price.',
      });
      return;
    }
    setQuickSaving(true);
    try {
      await updateProperty(property.id, {
        price: Number(quickPrice),
        availability: quickAvailability,
      });
      setQuickEditId(null);
    } catch (error) {
      console.error(error);
    } finally {
      setQuickSaving(false);
    }
  };

  const handleDelete = async (property) => {
    if (String(property.owner_id) !== String(ownerId)) return;
    const propTitle = property.name || property.title || 'this property';
    if (!window.confirm(`Delete "${propTitle}"? This action cannot be undone.`)) return;
    try {
      await deleteProperty(property.id);
    } catch (error) {
      console.error(error);
    }
  };

  const handleBookingStatus = async (id, status) => {
    try {
      await updateBookingStatus(id, status, null);
    } catch (error) {
      console.error(error);
    }
  };

  const handleProfileSave = async (event) => {
    event.preventDefault();
    setProfileSaving(true);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('profiles')
        .update({
          name: profile.name.trim(),
          phone: profile.phone.trim(),
          address: profile.address.trim(),
        })
        .eq('id', currentUser.id);

      if (error) throw error;

      setCurrentUser({
        ...currentUser,
        name: profile.name.trim(),
        phone: profile.phone.trim(),
        address: profile.address.trim(),
      });
      addToast({
        type: 'success',
        title: 'Profile Updated',
        message: 'Your owner profile details have been saved.',
      });
    } catch (error) {
      console.error(error);
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: error.message || 'Could not update profile.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  if (!ownerId) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md text-center bg-slate-900 border border-slate-700 rounded-3xl p-8 shadow-2xl">
          <Building2 size={44} className="mx-auto mb-4 text-amber-400" />
          <h1 className="text-2xl font-bold mb-3">Owner Account Not Linked</h1>
          <p className="text-slate-400 text-sm mb-6 leading-relaxed">
            Your account does not have an assigned Owner ID yet. Please ask the administrator to link your profile in Users & Settings.
          </p>
          <button
            onClick={logout}
            className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: 'properties', label: `My Properties (${myProperties.length})`, icon: Home },
    { id: 'purchases', label: `Purchase Requests (${myPurchaseRequests.length})`, icon: ShoppingBag },
    { id: 'bookings', label: `Booking Requests (${myBookings.length})`, icon: CalendarDays },
    { id: 'profile', label: 'My Profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#060f0c] text-white">
      {/* Owner Console Header */}
      <header className="border-b border-emerald-900/60 bg-[#04110d]/95 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-5 py-5 flex flex-col sm:flex-row justify-between sm:items-center gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-amber-400/35 flex items-center justify-center text-amber-400 shadow-lg">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-emerald-400 text-[11px] font-bold uppercase tracking-[0.2em]">
                LUXE ESTATE • Owner Console
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold mt-0.5 tracking-tight">
                Property Owner Workspace
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Signed in as <span className="text-amber-300 font-semibold">{currentUser?.name || 'Owner'}</span> ({currentUser?.email})
              </p>
            </div>
          </div>

          <button
            onClick={logout}
            className="self-start sm:self-auto flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-500/30 bg-rose-950/50 hover:bg-rose-900/70 text-rose-300 text-xs font-bold cursor-pointer transition-colors"
          >
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 py-8">
        {/* Owner KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="luxury-card rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center mb-3">
              <Home size={18} />
            </div>
            <p className="text-slate-400 text-[11px] uppercase font-bold tracking-wider">My Properties</p>
            <p className="text-3xl font-black mt-1 text-white">{myProperties.length}</p>
            <p className="text-xs text-emerald-400 mt-1">{availableCount} Currently Available</p>
          </div>

          <div className="luxury-card rounded-3xl p-5 border-amber-400/25">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-3">
              <TrendingUp size={18} />
            </div>
            <p className="text-slate-400 text-[11px] uppercase font-bold tracking-wider">My Portfolio Value</p>
            <p className="text-2xl font-black text-amber-300 mt-1">{formatCurrency(portfolioValue)}</p>
            <p className="text-xs text-slate-400 mt-1">Combined listed valuation</p>
          </div>

          <div className="luxury-card rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-400 flex items-center justify-center mb-3">
              <CalendarDays size={18} />
            </div>
            <p className="text-slate-400 text-[11px] uppercase font-bold tracking-wider">My Tour Requests</p>
            <p className="text-3xl font-black mt-1 text-white">{myBookings.length}</p>
            <p className="text-xs text-slate-400 mt-1">Across your listings</p>
          </div>

          <div className="luxury-card rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-3">
              <Clock size={18} />
            </div>
            <p className="text-slate-400 text-[11px] uppercase font-bold tracking-wider">Pending Approvals</p>
            <p className="text-3xl font-black mt-1 text-white">{pendingBookingsCount}</p>
            <p className="text-xs text-amber-300 mt-1">Awaiting your response</p>
          </div>
        </div>

        {/* Owner Navigation Tabs */}
        <nav className="flex flex-wrap gap-2.5 mb-7 pb-4 border-b border-emerald-900/60">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                activeTab === id
                  ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 shadow-lg'
                  : 'bg-[#081b15] text-slate-300 border border-emerald-900/70 hover:border-amber-400/40 hover:text-white'
              }`}
            >
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>

        {/* TAB 1: MY PROPERTIES */}
        {activeTab === 'properties' && (
          <section>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
              <div className="flex flex-col sm:flex-row gap-3 flex-1">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={propertySearch}
                    onChange={(e) => setPropertySearch(e.target.value)}
                    placeholder="Search your properties..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <select
                  value={availabilityFilter}
                  onChange={(e) => setAvailabilityFilter(e.target.value)}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
                >
                  <option value="All">All Statuses</option>
                  {AVAILABILITY_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={openAddForm}
                className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-sm cursor-pointer shadow-lg transition-all"
              >
                <Plus size={18} /> Add Property
              </button>
            </div>

            {filteredProperties.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
                <Home size={40} className="mx-auto text-slate-500 mb-3" />
                <h3 className="text-lg font-bold">No properties found</h3>
                <p className="text-slate-400 text-sm mt-1">
                  {myProperties.length === 0
                    ? 'Add your first property listing to start receiving buyer tour requests.'
                    : 'Try adjusting your search or status filter.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredProperties.map((property) => {
                  const title = property.name || property.title;
                  const imgSrc = getPrimaryPropertyImage(property);
                  const isCardBroken = imgSrc && cardFailedImages[property.id] === imgSrc;
                  const propType = property.type || property.property_type;
                  const isQuickEditing = quickEditId === property.id;

                  return (
                    <article
                      key={property.id}
                      className="overflow-hidden rounded-3xl luxury-card hover:border-amber-400/45 transition-all flex flex-col justify-between"
                    >
                      <div>
                        <div className="relative h-48 bg-[#040d0a]">
                          {imgSrc && !isCardBroken ? (
                            <img
                              src={imgSrc}
                              alt={title}
                              onError={() =>
                                setCardFailedImages((prev) => ({ ...prev, [property.id]: imgSrc }))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="h-full flex flex-col items-center justify-center px-4 text-center text-slate-400">
                              <ImageOff size={32} className="text-amber-400/60 mb-1.5" />
                              <span className="text-[11px] font-semibold">
                                Property Image Unavailable
                              </span>
                            </div>
                          )}
                          <div className="absolute top-3 left-3">
                            <TypeBadge type={propType} className="bg-white/95" />
                          </div>
                          <div className="absolute top-3 right-3">
                            <StatusBadge status={property.availability || 'Available'} />
                          </div>
                        </div>

                        <div className="p-5">
                          <h3 className="font-bold text-lg text-white">{title}</h3>
                          <p className="text-slate-400 text-xs mt-1.5 flex items-center gap-1.5">
                            <MapPin size={14} className="text-emerald-400 shrink-0" /> {property.location}
                          </p>
                          <p className="text-amber-400 font-black text-2xl mt-3">
                            {formatCurrency(property.price)}
                          </p>

                          <div className="flex flex-wrap gap-4 text-xs text-slate-400 mt-4 pt-3 border-t border-slate-800">
                            <span className="flex items-center gap-1">
                              <BedDouble size={14} /> {property.bedrooms || 0} Beds
                            </span>
                            <span className="flex items-center gap-1">
                              <Bath size={14} /> {property.bathrooms || 0} Baths
                            </span>
                            <span className="flex items-center gap-1">
                              <Ruler size={14} /> {property.area_sqft || 0} sq.ft.
                            </span>
                          </div>

                          {/* Inline Quick Price & Availability Update */}
                          {isQuickEditing && (
                            <div className="mt-4 p-3.5 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-3">
                              <p className="text-[11px] uppercase font-bold tracking-wider text-emerald-400">
                                Quick Price & Availability Update
                              </p>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="number"
                                  min="1"
                                  value={quickPrice}
                                  onChange={(e) => setQuickPrice(e.target.value)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                                  placeholder="Price"
                                />
                                <select
                                  value={quickAvailability}
                                  onChange={(e) => setQuickAvailability(e.target.value)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                                >
                                  {AVAILABILITY_OPTIONS.map((st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={quickSaving}
                                  onClick={() => saveQuickEdit(property)}
                                  className="flex-1 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                                >
                                  {quickSaving ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setQuickEditId(null)}
                                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="px-5 pb-5 flex flex-wrap gap-2">
                        <button
                          onClick={() => startQuickEdit(property)}
                          className="flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold cursor-pointer"
                        >
                          <DollarSign size={14} /> Price / Status
                        </button>
                        <button
                          onClick={() => openEditForm(property)}
                          className="flex-1 flex justify-center items-center gap-1.5 rounded-xl py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          <Pencil size={14} /> Edit
                        </button>
                        <button
                          onClick={() => handleDelete(property)}
                          className="flex justify-center items-center gap-1.5 rounded-xl px-3 py-2 bg-red-950/60 hover:bg-red-900/70 text-red-300 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: PURCHASE REQUESTS (Authorized Owner Scope Only) */}
        {activeTab === 'purchases' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">Purchase Requests for My Properties</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Review buyer offers and approve or reject purchase requests. Approving a request does not automatically mark your property as Sold.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {['All', 'Pending', 'Approved', 'Rejected', 'Completed'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPurchaseReqFilter(st)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                      purchaseReqFilter === st
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredPurchaseRequests.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
                <FileCheck2 size={40} className="mx-auto text-amber-400/50 mb-3" />
                <h3 className="font-bold text-lg text-white">No purchase requests</h3>
                <p className="text-slate-400 text-sm mt-1">
                  Purchase requests submitted by buyers for your properties will appear here for review.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPurchaseRequests.map((req) => {
                  const prop = myProperties.find((p) => String(p.id) === String(req.property_id));
                  const linkedPurchase = purchaseProgressByRequestId.get(req.id);
                  const propImg = getPrimaryPropertyImage(prop);
                  const isPending = req.status === 'Pending';

                  return (
                    <article
                      key={req.id}
                      className="rounded-2xl luxury-card p-5 flex flex-col lg:flex-row justify-between gap-5"
                    >
                      <div className="flex flex-col sm:flex-row gap-4 flex-1 min-w-0">
                        <div className="w-full sm:w-32 h-24 rounded-xl overflow-hidden bg-[#040d0a] border border-emerald-900/70 shrink-0">
                          {propImg ? (
                            <img
                              src={propImg}
                              alt={req.property_name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-500">
                              <ImageOff size={22} className="text-amber-400/50" />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h3 className="font-bold text-base text-white">
                              {req.property_name || prop?.name}
                            </h3>
                            <StatusBadge status={req.status} />
                            {linkedPurchase && (
                              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-semibold">
                                Progress: {linkedPurchase.purchase_status}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                            <span className="flex items-center gap-1.5 font-semibold">
                              <User size={14} className="text-amber-400" />
                              {req.buyer_name}
                            </span>
                            <span className="flex items-center gap-1.5 text-slate-400">
                              <Mail size={14} /> {req.buyer_email}
                            </span>
                            {req.buyer_phone && (
                              <span className="flex items-center gap-1.5 text-slate-400">
                                <Phone size={14} /> {req.buyer_phone}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-5 text-xs">
                            <span className="text-slate-400">
                              Listed:{' '}
                              <strong className="text-white">
                                {formatCurrency(req.listed_price, req.currency || 'INR')}
                              </strong>
                            </span>
                            <span className="text-slate-400">
                              Offer:{' '}
                              <strong className="text-amber-300">
                                {formatCurrency(req.offer_price || req.listed_price, req.currency || 'INR')}
                              </strong>
                            </span>
                            <span className="text-slate-400">
                              Financing: <strong className="text-emerald-300">{req.financing_type}</strong>
                            </span>
                            <span className="text-slate-500">{formatDate(req.created_at)}</span>
                          </div>

                          {req.buyer_notes && (
                            <p className="text-slate-300 text-xs bg-[#040d0a] border border-emerald-900/60 rounded-xl p-3">
                              &ldquo;{req.buyer_notes}&rdquo;
                            </p>
                          )}

                          {req.decision_notes && (
                            <p className="text-emerald-300 text-xs">
                              Decision note: {req.decision_notes}
                            </p>
                          )}
                        </div>
                      </div>

                      {isPending && (
                        <div className="flex flex-col gap-2.5 lg:w-72 shrink-0">
                          <input
                            type="text"
                            value={decisionNotesMap[req.id] || ''}
                            onChange={(e) =>
                              setDecisionNotesMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            placeholder="Optional response note for buyer..."
                            className="w-full px-3 py-2 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={reviewingReqId === req.id}
                              onClick={() => handleReviewPurchaseRequest(req.id, 'Approved')}
                              className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle size={15} /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={reviewingReqId === req.id}
                              onClick={() => handleReviewPurchaseRequest(req.id, 'Rejected')}
                              className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-950/80 hover:bg-red-900 text-red-200 border border-red-500/30 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <XCircle size={15} /> Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {myDirectPurchases.length > 0 && (
              <div className="pt-4 border-t border-emerald-900/60 space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                  Direct Online Purchase Progress
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {myDirectPurchases.map((pur) => (
                    <div
                      key={pur.id}
                      className="rounded-2xl luxury-card p-4 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-white truncate">{pur.property_name}</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Buyer: <span className="text-slate-200">{pur.buyer_name}</span> •{' '}
                          {formatDate(pur.created_at)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusBadge status={pur.purchase_status} />
                        <p className="text-xs font-extrabold text-amber-300 mt-1">
                          {formatCurrency(pur.amount, pur.currency || 'INR')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: BOOKING REQUESTS */}
        {activeTab === 'bookings' && (
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <h2 className="text-xl font-bold">Booking Requests for My Properties</h2>
              <div className="flex flex-wrap gap-2">
                {['All', 'Pending', 'Approved', 'Completed', 'Rejected'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setBookingFilter(st)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                      bookingFilter === st
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredBookings.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
                <CalendarDays size={40} className="mx-auto text-slate-500 mb-3" />
                <h3 className="font-bold text-lg">No booking requests</h3>
                <p className="text-slate-400 text-sm mt-1">
                  Tour requests submitted by buyers for your properties will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredBookings.map((booking) => {
                  const property = myProperties.find(
                    (p) => String(p.id) === String(booking.property_id)
                  );
                  return (
                    <article
                      key={booking.id}
                      className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-bold text-base text-white">
                            {property?.name || property?.title || `Property #${booking.property_id}`}
                          </h3>
                          <StatusBadge status={booking.status} />
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                          <span className="flex items-center gap-1.5 font-semibold">
                            <User size={14} className="text-amber-400" />
                            {booking.customer_name || 'Buyer'}
                          </span>
                          {booking.customer_email && (
                            <span className="flex items-center gap-1.5 text-slate-400">
                              <Mail size={14} /> {booking.customer_email}
                            </span>
                          )}
                          {booking.customer_phone && (
                            <span className="flex items-center gap-1.5 text-slate-400">
                              <Phone size={14} /> {booking.customer_phone}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                          <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                            <CalendarDays size={14} /> {formatDate(booking.visit_date)}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Clock size={14} /> {booking.time_slot || booking.visit_time || 'Afternoon'}
                          </span>
                        </div>

                        {(booking.notes || booking.message) && (
                          <p className="text-slate-300 text-xs bg-slate-950/80 border border-slate-800 rounded-xl p-3 mt-2">
                            {booking.notes || booking.message}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        {booking.status === 'Pending' && (
                          <>
                            <button
                              onClick={() => handleBookingStatus(booking.id, 'Approved')}
                              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                            >
                              <CheckCircle size={15} /> Approve
                            </button>
                            <button
                              onClick={() => handleBookingStatus(booking.id, 'Rejected')}
                              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-950/80 hover:bg-red-900 text-red-200 border border-red-500/30 text-xs font-bold cursor-pointer"
                            >
                              <XCircle size={15} /> Reject
                            </button>
                          </>
                        )}
                        {booking.status === 'Approved' && (
                          <button
                            onClick={() => handleBookingStatus(booking.id, 'Completed')}
                            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <CheckCircle size={15} className="text-emerald-400" /> Mark Completed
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

        {/* TAB 3: MY PROFILE */}
        {activeTab === 'profile' && (
          <section className="max-w-2xl">
            <h2 className="text-xl font-bold mb-5">My Owner Profile</h2>
            <form
              onSubmit={handleProfileSave}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5"
            >
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-slate-400">
                  Registered Email (Read Only)
                </span>
                <input
                  type="email"
                  value={currentUser?.email || ''}
                  disabled
                  className="w-full mt-2 rounded-xl bg-slate-950 border border-slate-800 p-3 text-slate-400 text-sm font-mono"
                />
              </div>

              {[
                ['name', 'Full Name'],
                ['phone', 'Phone Number'],
                ['address', 'Office / Residential Address'],
              ].map(([field, label]) => (
                <label key={field} className="block">
                  <span className="text-xs uppercase font-bold tracking-wider text-slate-300">
                    {label}
                  </span>
                  <input
                    value={profile[field]}
                    onChange={(e) => setProfile({ ...profile, [field]: e.target.value })}
                    className="w-full mt-2 rounded-xl bg-slate-800 border border-slate-700 p-3 text-white text-sm focus:outline-none focus:border-emerald-400"
                    required={field === 'name'}
                  />
                </label>
              ))}

              <button
                type="submit"
                disabled={profileSaving}
                className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm px-6 py-3 cursor-pointer"
              >
                <Save size={17} /> {profileSaving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Add / Edit Property Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handlePropertySave}
            className="w-full max-w-3xl my-8 rounded-3xl bg-[#071611] border border-emerald-800/80 p-6 sm:p-8 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-xl font-bold text-white">
                  {editingId ? 'Edit Property Listing' : 'Add New Property'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  This listing is linked directly to your Owner account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-2 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X />
              </button>
            </div>

            {formError && (
              <div className="mb-5 p-3.5 rounded-2xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="flex-1 leading-relaxed">{formError}</div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                ['name', 'Property Name *', 'text'],
                ['location', 'City / Location *', 'text'],
                ['address', 'Full Street Address *', 'text'],
                ['price', 'Price (INR ₹) *', 'number'],
                ['bedrooms', 'Bedrooms', 'number'],
                ['bathrooms', 'Bathrooms', 'number'],
                ['area_sqft', 'Area (sq.ft.)', 'number'],
              ].map(([field, label, type]) => (
                <label key={field} className="block">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    {label}
                  </span>
                  <input
                    type={type}
                    min={type === 'number' ? '0' : undefined}
                    step={field === 'bedrooms' || field === 'bathrooms' ? '1' : undefined}
                    value={form[field]}
                    onChange={(e) => updateForm(field, e.target.value)}
                    required={['name', 'location', 'address', 'price'].includes(field)}
                    className="w-full mt-1.5 rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white focus:outline-none focus:border-emerald-400"
                  />
                </label>
              ))}

              {/* Property Image Upload + URL & Live Preview */}
              <div className="md:col-span-2 rounded-2xl bg-[#040e0b] border border-emerald-900/70 p-4 space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400 block">
                  Property Cover Image
                </span>
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-full sm:w-40 h-24 rounded-xl overflow-hidden bg-[#071611] border border-emerald-900/80 shrink-0 relative">
                    {(() => {
                      const previewUrl = resolvePropertyImageUrl(form.image);
                      if (previewUrl && previewFailedUrl !== previewUrl) {
                        return (
                          <img
                            src={previewUrl}
                            alt="Cover preview"
                            onError={() => setPreviewFailedUrl(previewUrl)}
                            className="w-full h-full object-cover"
                          />
                        );
                      }
                      return (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 text-[11px] text-center px-2">
                          <ImageOff className="w-5 h-5 text-amber-400/60 mb-1" />
                          <span>{previewUrl ? 'Invalid image URL' : 'No image yet'}</span>
                        </div>
                      );
                    })()}
                    {uploadingImage && (
                      <div className="absolute inset-0 bg-black/75 flex items-center justify-center text-amber-300 text-xs font-bold">
                        Uploading...
                      </div>
                    )}
                  </div>
                  <div className="flex-1 w-full space-y-2.5">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                        Upload property photos (JPG, PNG, WebP up to 10MB each)
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        disabled={uploadingImage}
                        onChange={handleOwnerImageUpload}
                        className="block w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-400 file:text-slate-950 hover:file:bg-amber-300 cursor-pointer disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-slate-300 block mb-1">
                        Or direct Image URL
                      </span>
                      <input
                        type="url"
                        value={form.image}
                        onChange={(e) => {
                          setPreviewFailedUrl(null);
                          updateForm('image', e.target.value);
                        }}
                        placeholder="https://example.com/property.jpg"
                        className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                      {isKnownNonImagePageUrl(form.image) && (
                        <p className="text-[11px] text-amber-300 mt-1">
                          This URL points to a web viewer page instead of a direct image file. Upload a photo above.
                        </p>
                      )}
                    </div>
                    {Array.isArray(form.images) && form.images.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {form.images.map((imgUrl, idx) => (
                          <div
                            key={`${imgUrl}-${idx}`}
                            className="relative w-12 h-10 rounded-lg overflow-hidden border border-emerald-800 bg-[#071611]"
                          >
                            <img src={imgUrl} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() =>
                                setForm((prev) => {
                                  const nextImages = (prev.images || []).filter((u) => u !== imgUrl);
                                  return {
                                    ...prev,
                                    image: prev.image === imgUrl ? nextImages[0] || '' : prev.image,
                                    images: nextImages,
                                  };
                                })
                              }
                              className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/80 text-rose-300 hover:text-white cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <OpenStreetMapLocationPicker
                latitude={form.latitude}
                longitude={form.longitude}
                address={form.address}
                location={form.location}
                onSelectLocation={handleMapLocationSelect}
              />

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Property Type
                </span>
                <select
                  value={form.type}
                  onChange={(e) => updateForm('type', e.target.value)}
                  className="w-full mt-1.5 rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white focus:outline-none focus:border-emerald-400"
                >
                  {PROPERTY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Availability
                </span>
                <select
                  value={form.availability}
                  onChange={(e) => updateForm('availability', e.target.value)}
                  className="w-full mt-1.5 rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white focus:outline-none focus:border-emerald-400"
                >
                  {AVAILABILITY_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block md:col-span-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Description
                </span>
                <textarea
                  value={form.description}
                  onChange={(e) => updateForm('description', e.target.value)}
                  rows={3}
                  className="w-full mt-1.5 rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </label>
            </div>

            <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-5 py-2.5 rounded-xl border border-slate-700 text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                {saving ? 'Saving...' : editingId ? 'Update Property' : 'Publish Property'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
