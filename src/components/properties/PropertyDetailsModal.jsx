import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { getPropertyImages } from '../../utils/propertyImages';
import { StatusBadge, TypeBadge } from '../common/Badge';
import {
  X,
  MapPin,
  Bed,
  Bath,
  Maximize2,
  Calendar,
  Phone,
  Mail,
  User,
  ShieldCheck,
  CheckCircle,
  Building,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Loader2,
  Images,
  ShoppingBag,
} from 'lucide-react';

const PropertyDetailsContent = ({ property, owners, currentUser, onClose, onBookTour, onBuyNow, onEdit, onDelete }) => {
  const images = getPropertyImages(property);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingMap, setLoadingMap] = useState({});
  const [errorMap, setErrorMap] = useState({});

  const safeIndex = images.length > 0 ? Math.min(activeIndex, images.length - 1) : 0;
  const activeUrl = images[safeIndex] || null;
  const hasFailed = activeUrl ? Boolean(errorMap[activeUrl]) : true;
  const isImageLoading = Boolean(activeUrl && !hasFailed && loadingMap[activeUrl] !== false);

  const goPrev = useCallback(() => {
    if (images.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length]);

  const goNext = useCallback(() => {
    if (images.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % images.length);
  }, [images.length]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, goPrev, goNext]);

  const owner = owners.find((o) => o.id === property.owner_id);

  const canManage =
    currentUser &&
    (currentUser.role === 'admin' ||
      (currentUser.role === 'owner' && String(property.owner_id) === String(currentUser.owner_id)));

  const amenitiesList = Array.isArray(property.amenities)
    ? property.amenities
    : typeof property.amenities === 'string'
    ? property.amenities.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  return (
    <div className="relative w-full max-w-4xl my-6 bg-[#071611] text-white rounded-3xl shadow-2xl border border-emerald-800/70 overflow-hidden">
      {/* Close Button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close property details"
        className="absolute top-4 right-4 z-30 p-2.5 rounded-full bg-black/75 hover:bg-black text-white border border-white/20 backdrop-blur-md transition-all cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>

      {/* Responsive Medium-Premium Property Image Gallery */}
      <div className="relative w-full h-64 sm:h-80 md:h-[22rem] bg-[#040d0a] overflow-hidden select-none">
        {/* Badges Overlay */}
        <div className="absolute top-4 left-4 z-20 flex flex-wrap gap-2">
          <TypeBadge type={property.type} className="bg-black/75 text-white border-white/20 backdrop-blur-md font-bold" />
          <StatusBadge status={property.availability} className="backdrop-blur-md font-bold shadow-md" />
          {images.length > 1 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-black/75 text-amber-300 border border-amber-400/30 backdrop-blur-md">
              <Images className="w-3 h-3" />
              <span>
                {safeIndex + 1} / {images.length}
              </span>
            </span>
          )}
        </div>

        {/* Loading Shimmer */}
        {isImageLoading && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#06140f] animate-pulse">
            <Loader2 className="w-7 h-7 text-amber-400 animate-spin mb-2" />
            <span className="text-xs font-semibold text-slate-400 tracking-wide">
              Loading property media...
            </span>
          </div>
        )}

        {/* Active Image or Clean Unavailable Placeholder */}
        {activeUrl && !hasFailed ? (
          <img
            key={activeUrl}
            src={activeUrl}
            alt={`${property.name} — view ${safeIndex + 1}`}
            onLoad={() => setLoadingMap((prev) => ({ ...prev, [activeUrl]: false }))}
            onError={() => {
              setLoadingMap((prev) => ({ ...prev, [activeUrl]: false }));
              setErrorMap((prev) => ({ ...prev, [activeUrl]: true }));
            }}
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              isImageLoading ? 'opacity-0' : 'opacity-100'
            }`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-gradient-to-br from-[#061813] via-[#040e0b] to-[#081511]">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-400/25 flex items-center justify-center text-amber-400 mb-3">
              <ImageOff className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-white">Property Image Unavailable</p>
            <p className="text-xs text-slate-400 mt-1 max-w-md">
              {activeUrl
                ? 'The configured image URL could not be loaded as a valid image asset. Edit the listing to upload a JPG, PNG, or WebP photo.'
                : 'No photo has been uploaded for this property yet.'}
            </p>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#071611] to-transparent pointer-events-none" />

        {/* Carousel Navigation Arrows (when multiple images) */}
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous property image"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/65 hover:bg-black text-white border border-white/15 backdrop-blur-md transition-all cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next property image"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/65 hover:bg-black text-white border border-white/15 backdrop-blur-md transition-all cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Multi-Image Thumbnail Strip */}
      {images.length > 1 && (
        <div className="px-6 py-3 bg-[#040f0b] border-y border-emerald-900/60 flex items-center gap-2.5 overflow-x-auto">
          {images.map((url, idx) => {
            const isSelected = idx === safeIndex;
            const thumbFailed = Boolean(errorMap[url]);
            return (
              <button
                key={url}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`relative w-16 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-amber-400 shadow-md scale-105'
                    : 'border-emerald-900/70 opacity-70 hover:opacity-100'
                }`}
              >
                {thumbFailed ? (
                  <div className="w-full h-full bg-[#081a14] flex items-center justify-center text-slate-500">
                    <ImageOff className="w-3.5 h-3.5" />
                  </div>
                ) : (
                  <img
                    src={url}
                    alt={`${property.name} thumbnail ${idx + 1}`}
                    onError={() => setErrorMap((prev) => ({ ...prev, [url]: true }))}
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Property Title & Valuation Band */}
      <div className="px-6 sm:px-8 pt-5 pb-4 border-b border-emerald-900/60 flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#071611]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-amber-300 font-semibold mb-1">
            <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{property.location}</span>
            {property.address && <span className="text-slate-400 truncate">({property.address})</span>}
          </div>
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
            {property.name}
          </h2>
        </div>

        <div className="sm:text-right shrink-0">
          <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-emerald-400 block">
            Listing Valuation
          </span>
          <span className="text-2xl sm:text-3xl font-black text-amber-400">
            {formatCurrency(property.price)}
          </span>
        </div>
      </div>

      {/* Modal Body */}
      <div className="p-6 sm:p-8 space-y-6 max-h-[52vh] overflow-y-auto">
        {/* Key Specifications */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-5 rounded-2xl bg-[#0a2119] border border-emerald-900/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/25 text-amber-400 flex items-center justify-center shrink-0">
              <Bed className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-400 font-medium">Bedrooms</p>
              <p className="text-base font-bold text-white">{property.bedrooms} Suites</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/25 text-amber-400 flex items-center justify-center shrink-0">
              <Bath className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-400 font-medium">Bathrooms</p>
              <p className="text-base font-bold text-white">{property.bathrooms} Baths</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/25 text-amber-400 flex items-center justify-center shrink-0">
              <Maximize2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-400 font-medium">Total Area</p>
              <p className="text-base font-bold text-white">{formatNumber(property.area_sqft)} sq. ft.</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/25 text-amber-400 flex items-center justify-center shrink-0">
              <Building className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-400 font-medium">Year Built</p>
              <p className="text-base font-bold text-white">{property.year_built || '2024'}</p>
            </div>
          </div>
        </div>

        {/* Description */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400 mb-2">
            Architectural Overview
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            {property.description || 'Bespoke luxury estate registered on the LUXE ESTATE platform.'}
          </p>
        </div>

        {/* Amenities */}
        {amenitiesList.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400 mb-3">
              Signature Amenities &amp; Features
            </h3>
            <div className="flex flex-wrap gap-2">
              {amenitiesList.map((item, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0b241c] border border-emerald-900/70 text-slate-200 text-xs font-semibold"
                >
                  <CheckCircle className="w-3.5 h-3.5 text-amber-400" />
                  <span>{item}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Owner & Direct Verification */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
          <div className="p-5 rounded-2xl bg-[#0a2119] border border-emerald-900/70">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400 mb-3">
              <User className="w-4 h-4" />
              <span>Verified Property Owner</span>
            </div>
            {owner ? (
              <div>
                <h4 className="text-sm font-bold text-white">{owner.name}</h4>
                {owner.address && <p className="text-xs text-slate-400 mt-0.5">{owner.address}</p>}
                <div className="mt-3 space-y-1.5 text-xs text-slate-300">
                  {owner.phone && (
                    <p className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-emerald-400" />
                      <a href={`tel:${owner.phone}`} className="hover:text-amber-300 transition-colors font-medium">
                        {owner.phone}
                      </a>
                    </p>
                  )}
                  {owner.email && (
                    <p className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-emerald-400" />
                      <a href={`mailto:${owner.email}`} className="hover:text-amber-300 transition-colors font-medium">
                        {owner.email}
                      </a>
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Direct Institutional Ownership</p>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-[#0a2119] border border-emerald-900/70 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">
                <ShieldCheck className="w-4 h-4" />
                <span>Direct Private Viewing</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Tour requests are coordinated directly with the verified property owner and LUXE ESTATE administration with real-time confirmation tracking.
              </p>
            </div>
            {property.latitude != null && property.longitude != null && (
              <p className="text-[11px] font-mono text-amber-300/90 mt-3">
                GPS Verified: {Number(property.latitude).toFixed(4)}, {Number(property.longitude).toFixed(4)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-6 bg-[#040f0b] border-t border-emerald-900/60 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {canManage && onEdit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(property);
              }}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#0a231c] border border-emerald-800 text-slate-200 hover:border-amber-400/50 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5 text-amber-400" />
              <span>Edit Property</span>
            </button>
          )}
          {canManage && onDelete && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete(property);
              }}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-300 hover:bg-rose-900/60 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-semibold text-slate-300 hover:text-white rounded-xl transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onBookTour}
            disabled={property.availability === 'Sold'}
            className={`flex-1 sm:flex-initial px-5 py-2.5 text-sm font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer ${
              property.availability === 'Sold'
                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                : 'bg-[#0a231c] border border-emerald-700/70 hover:border-amber-400/50 text-emerald-200'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Schedule Tour</span>
          </button>
          {currentUser?.role === 'customer' && property.availability === 'Available' && onBuyNow && (
            <button
              type="button"
              onClick={onBuyNow}
              className="flex-1 sm:flex-initial px-6 py-2.5 text-sm font-extrabold rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Buy Now</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const PropertyDetailsModal = ({ onEdit, onDelete }) => {
  const {
    selectedProperty,
    setSelectedProperty,
    setBookingProperty,
    setPurchaseProperty,
    owners,
    currentUser,
  } = useApp();

  if (!selectedProperty) return null;

  const handleClose = () => setSelectedProperty(null);
  const handleBookTour = () => {
    const target = selectedProperty;
    setSelectedProperty(null);
    setBookingProperty(target);
  };
  const handleBuyNow = () => {
    const target = selectedProperty;
    setSelectedProperty(null);
    setPurchaseProperty(target);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <PropertyDetailsContent
        key={selectedProperty.id}
        property={selectedProperty}
        owners={owners}
        currentUser={currentUser}
        onClose={handleClose}
        onBookTour={handleBookTour}
        onBuyNow={handleBuyNow}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </div>
  );
};
