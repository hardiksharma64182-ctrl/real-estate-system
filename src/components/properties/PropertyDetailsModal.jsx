import React from 'react';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatNumber } from '../../utils/formatters';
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
} from 'lucide-react';

export const PropertyDetailsModal = ({ onEdit, onDelete }) => {
  const {
    selectedProperty,
    setSelectedProperty,
    setBookingProperty,
    owners,
    currentUser,
  } = useApp();

  if (!selectedProperty) return null;

  const property = selectedProperty;
  const owner = owners.find((o) => o.id === property.owner_id);

  const canManage =
    currentUser &&
    (currentUser.role === 'admin' ||
      (currentUser.role === 'owner' && String(property.owner_id) === String(currentUser.owner_id)));

  const handleBookTour = () => {
    setSelectedProperty(null);
    setBookingProperty(property);
  };

  const amenitiesList = Array.isArray(property.amenities)
    ? property.amenities
    : typeof property.amenities === 'string'
    ? property.amenities.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl my-8 bg-[#071611] text-white rounded-3xl shadow-2xl border border-emerald-800/70 overflow-hidden">
        {/* Close Button */}
        <button
          onClick={() => setSelectedProperty(null)}
          className="absolute top-4 right-4 z-20 p-2.5 rounded-full bg-black/70 hover:bg-black text-white border border-white/15 backdrop-blur-md transition-all cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Hero Photo Banner */}
        <div className="relative aspect-[21/9] sm:aspect-[2/1] w-full bg-[#040d0a] overflow-hidden">
          <img
            src={property.image}
            alt={property.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#071611] via-black/30 to-transparent" />

          {/* Top Badges */}
          <div className="absolute top-4 left-4 flex gap-2">
            <TypeBadge type={property.type} className="bg-black/75 text-white border-white/20 backdrop-blur-md font-bold" />
            <StatusBadge status={property.availability} className="backdrop-blur-md font-bold shadow-md" />
          </div>

          {/* Title & Price */}
          <div className="absolute bottom-6 left-6 right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-white">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-amber-300 font-semibold mb-1.5">
                <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{property.location}</span>
                {property.address && <span className="opacity-75">({property.address})</span>}
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight">
                {property.name}
              </h2>
            </div>
            <div className="sm:text-right shrink-0">
              <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-emerald-300 block">
                Listing Valuation
              </span>
              <span className="text-3xl sm:text-4xl font-black text-amber-400 drop-shadow-md">
                {formatCurrency(property.price)}
              </span>
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 sm:p-8 space-y-7 max-h-[60vh] overflow-y-auto">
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

          {/* Owner & Direct Verification Cards */}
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
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const toEdit = selectedProperty;
                    setSelectedProperty(null);
                    if (onEdit) onEdit(toEdit);
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#0a231c] border border-emerald-800 text-slate-200 hover:border-amber-400/50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Edit Property</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const toDelete = selectedProperty;
                    setSelectedProperty(null);
                    if (onDelete) onDelete(toDelete);
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-300 hover:bg-rose-900/60 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setSelectedProperty(null)}
              className="px-5 py-2.5 text-sm font-semibold text-slate-300 hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleBookTour}
              disabled={property.availability === 'Sold'}
              className={`flex-1 sm:flex-initial px-6 py-2.5 text-sm font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer ${
                property.availability === 'Sold'
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950'
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>Schedule Private Tour</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
