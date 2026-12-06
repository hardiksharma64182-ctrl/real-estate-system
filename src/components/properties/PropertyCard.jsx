import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import { StatusBadge, TypeBadge } from '../common/Badge';
import { MapPin, Bed, Bath, Maximize2, Calendar, Eye, Edit2, Trash2, ImageOff } from 'lucide-react';

export const PropertyCard = ({
  property,
  onEdit,
  onDelete,
  showAdminActions = true,
}) => {
  const { setSelectedProperty, setBookingProperty, currentUser } = useApp();
  const imageUrl = getPrimaryPropertyImage(property);
  const [failedSrc, setFailedSrc] = useState(null);
  const hasImage = Boolean(imageUrl && failedSrc !== imageUrl);

  const canManage =
    showAdminActions &&
    currentUser &&
    (currentUser.role === 'admin' ||
      (currentUser.role === 'owner' && String(property.owner_id) === String(currentUser.owner_id)));

  return (
    <div className="group luxury-card rounded-3xl hover:border-amber-400/50 transition-all duration-300 flex flex-col overflow-hidden hover:-translate-y-1.5">
      {/* Property Image Container */}
      <div className="relative aspect-[16/10] overflow-hidden bg-[#061510]">
        {hasImage ? (
          <img
            src={imageUrl}
            alt={property.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
            loading="lazy"
            onError={() => setFailedSrc(imageUrl)}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#061813] to-[#040e0b] text-slate-400 px-4 text-center">
            <ImageOff className="w-7 h-7 text-amber-400/60 mb-1.5" />
            <span className="text-[11px] font-semibold tracking-wide text-slate-400">
              Property Image Unavailable
            </span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#030b08]/90 via-transparent to-black/35 pointer-events-none" />

        {/* Top Badges */}
        <div className="absolute top-3.5 left-3.5 flex flex-wrap gap-1.5 z-10">
          <TypeBadge type={property.type} className="bg-black/75 text-white border-white/20 backdrop-blur-md font-semibold" />
          {property.featured && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 shadow-md">
              Featured
            </span>
          )}
        </div>

        <div className="absolute top-3.5 right-3.5 z-10">
          <StatusBadge status={property.availability} className="backdrop-blur-md font-semibold shadow-sm" />
        </div>

        {/* Price Tag */}
        <div className="absolute bottom-3.5 left-4 z-10">
          <span className="text-xl sm:text-2xl font-black text-amber-300 drop-shadow-md">
            {formatCurrency(property.price)}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-emerald-300/85 mb-1.5">
            <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{property.location}</span>
          </div>

          <h3
            onClick={() => setSelectedProperty(property)}
            className="text-lg font-bold text-white group-hover:text-amber-300 transition-colors line-clamp-1 cursor-pointer"
            title={property.name}
          >
            {property.name}
          </h3>

          <p className="mt-2 text-xs text-slate-400 line-clamp-2 leading-relaxed">
            {property.description || 'Exclusive residence offering bespoke architectural craftsmanship and private serenity.'}
          </p>
        </div>

        <div>
          <div className="mt-4 pt-4 border-t border-emerald-900/60 grid grid-cols-3 gap-2 text-slate-300 text-xs">
            <div className="flex items-center gap-1.5">
              <Bed className="w-4 h-4 text-emerald-400" />
              <span>
                <strong className="text-white">{property.bedrooms}</strong>{' '}
                {property.type === 'Commercial' ? 'Offices' : 'Beds'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Bath className="w-4 h-4 text-emerald-400" />
              <span>
                <strong className="text-white">{property.bathrooms}</strong> Baths
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Maximize2 className="w-4 h-4 text-emerald-400" />
              <span>
                <strong className="text-white">{formatNumber(property.area_sqft)}</strong> sqft
              </span>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-emerald-900/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1">
              <button
                type="button"
                onClick={() => setSelectedProperty(property)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[#0a231c] hover:bg-[#0f3329] border border-emerald-800/70 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-amber-400" />
                <span>Details</span>
              </button>

              <button
                type="button"
                onClick={() => setBookingProperty(property)}
                disabled={property.availability === 'Sold'}
                className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  property.availability === 'Sold'
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-gradient-to-r from-amber-300 to-amber-500 hover:brightness-105 text-slate-950 shadow-md shadow-amber-500/10'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Book Tour</span>
              </button>
            </div>

            {canManage && (
              <div className="flex items-center gap-1 pl-1.5 border-l border-emerald-900/70">
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(property)}
                    className="p-2 text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-lg transition-colors cursor-pointer"
                    title="Edit Property"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(property)}
                    className="p-2 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                    title="Delete Property"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
