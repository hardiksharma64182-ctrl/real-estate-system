import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { dataService } from '../../services/dataService';
import { getPropertyImages, isKnownNonImagePageUrl, resolvePropertyImageUrl } from '../../utils/propertyImages';
import { OpenStreetMapLocationPicker } from '../owner/OpenStreetMapLocationPicker';
import { X, Image, ImageOff, IndianRupee, Home, Maximize2, User, Trash2 } from 'lucide-react';

export const PropertyFormModal = ({
  isOpen,
  onClose,
  initialData = null,
}) => {
  const { addProperty, updateProperty, owners, currentUser } = useApp();

  const isEditing = Boolean(initialData?.id);
  const isOwnerUser = currentUser?.role === 'owner';
  const lockedOwnerId = isOwnerUser ? currentUser?.owner_id || '' : '';

  const [formData, setFormData] = useState({
    name: '',
    location: '',
    address: '',
    latitude: '',
    longitude: '',
    price: '',
    type: 'Villa',
    bedrooms: 4,
    bathrooms: 4.5,
    area_sqft: 4500,
    availability: 'Available',
    featured: false,
    owner_id: '',
    image: '',
    images: [],
    description: '',
    amenities: '',
  });

  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewFailedUrl, setPreviewFailedUrl] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialData) {
      const existingGallery = getPropertyImages(initialData);
      setFormData({
        name: initialData.name || '',
        location: initialData.location || '',
        address: initialData.address || '',
        latitude: initialData.latitude ?? '',
        longitude: initialData.longitude ?? '',
        price: initialData.price ?? '',
        type: initialData.type || 'Villa',
        bedrooms: initialData.bedrooms ?? 0,
        bathrooms: initialData.bathrooms ?? 1,
        area_sqft: initialData.area_sqft ?? 1000,
        availability: initialData.availability || 'Available',
        featured: Boolean(initialData.featured),
        owner_id: initialData.owner_id || '',
        image: initialData.image || existingGallery[0] || '',
        images: existingGallery,
        description: initialData.description || '',
        amenities: Array.isArray(initialData.amenities)
          ? initialData.amenities.join(', ')
          : initialData.amenities || '',
      });
    } else {
      setFormData({
        name: '',
        location: '',
        address: '',
        latitude: '',
        longitude: '',
        price: '',
        type: 'Villa',
        bedrooms: 4,
        bathrooms: 4.5,
        area_sqft: 4500,
        availability: 'Available',
        featured: false,
        owner_id: isOwnerUser ? lockedOwnerId : owners[0]?.id || '',
        image: '',
        images: [],
        description: '',
        amenities: '',
      });
    }
    setError('');
  }, [initialData, owners, isOpen, isOwnerUser, lockedOwnerId]);

  if (!isOpen) return null;

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setError('');
    try {
      setUploadingImage(true);
      const uploadedUrls = await dataService.uploadPropertyImages(files, {
        propertyId: initialData?.id || null,
        ownerId: (isOwnerUser ? lockedOwnerId : formData.owner_id) || null,
      });
      setPreviewFailedUrl(null);
      setFormData((prev) => {
        const merged = Array.from(
          new Set([
            ...(Array.isArray(prev.images) ? prev.images : []),
            ...uploadedUrls,
          ])
        );
        return {
          ...prev,
          image: prev.image && !isKnownNonImagePageUrl(prev.image) ? prev.image : uploadedUrls[0] || prev.image,
          images: merged,
        };
      });
    } catch (err) {
      setError(err?.message || 'Could not upload property image. Please verify file format (JPG, PNG, WebP) and storage settings.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveGalleryImage = (urlToRemove) => {
    setFormData((prev) => {
      const nextImages = (prev.images || []).filter((u) => u !== urlToRemove);
      const nextPrimary = prev.image === urlToRemove ? nextImages[0] || '' : prev.image;
      return { ...prev, image: nextPrimary, images: nextImages };
    });
  };

  const handleMapLocationSelect = (updates) => {
    setFormData((prev) => ({
      ...prev,
      ...(updates.latitude !== undefined ? { latitude: updates.latitude } : {}),
      ...(updates.longitude !== undefined ? { longitude: updates.longitude } : {}),
      ...(updates.location !== undefined ? { location: updates.location } : {}),
      ...(updates.address !== undefined ? { address: updates.address } : {}),
    }));
  };

  const resolvedPreviewUrl = resolvePropertyImageUrl(formData.image);
  const showPreview = Boolean(resolvedPreviewUrl && previewFailedUrl !== resolvedPreviewUrl);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.location || !formData.price) {
      setError('Property name, location, and price are required.');
      return;
    }

    const hasLat = formData.latitude !== '' && formData.latitude !== null && formData.latitude !== undefined;
    const hasLng = formData.longitude !== '' && formData.longitude !== null && formData.longitude !== undefined;
    if (hasLat !== hasLng) {
      setError('Please provide both Latitude and Longitude, or clear both coordinate fields.');
      return;
    }
    if (hasLat && hasLng) {
      const latNum = Number(formData.latitude);
      const lngNum = Number(formData.longitude);
      if (
        !Number.isFinite(latNum) ||
        !Number.isFinite(lngNum) ||
        latNum < -90 ||
        latNum > 90 ||
        lngNum < -180 ||
        lngNum > 180
      ) {
        setError('Latitude must be between -90 and 90, and Longitude between -180 and 180.');
        return;
      }
    }

    setError('');
    try {
      const primaryImg = formData.image.trim() || null;
      const galleryList = Array.from(
        new Set(
          [
            ...(primaryImg && !isKnownNonImagePageUrl(primaryImg) ? [primaryImg] : []),
            ...(Array.isArray(formData.images) ? formData.images : []),
          ].filter(Boolean)
        )
      );

      const payload = {
        name: formData.name.trim(),
        location: formData.location.trim(),
        address: formData.address.trim(),
        latitude: hasLat ? Number(formData.latitude) : null,
        longitude: hasLng ? Number(formData.longitude) : null,
        price: Number(formData.price),
        type: formData.type,
        bedrooms: Number(formData.bedrooms),
        bathrooms: Number(formData.bathrooms),
        area_sqft: Number(formData.area_sqft),
        availability: formData.availability,
        featured: isOwnerUser ? Boolean(initialData?.featured) : Boolean(formData.featured),
        owner_id: isOwnerUser ? lockedOwnerId : formData.owner_id ? formData.owner_id : null,
        image: primaryImg || galleryList[0] || null,
        images: galleryList,
        description: formData.description.trim(),
        amenities:
          typeof formData.amenities === 'string'
            ? formData.amenities.split(',').map((s) => s.trim()).filter(Boolean)
            : formData.amenities,
      };

      if (isEditing) {
        await updateProperty(initialData.id, payload);
      } else {
        await addProperty(payload);
      }

      onClose();
    } catch (err) {
      console.error('Property save failed:', err);
      setError(err?.message || String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl my-8 bg-[#071611] text-white rounded-3xl shadow-2xl border border-emerald-800/70 overflow-hidden">
        {/* Modal Header */}
        <div className="bg-[#040f0b] border-b border-emerald-900/60 p-6 sm:p-8 flex items-center justify-between">
          <div>
            <span className="text-xs uppercase tracking-[0.2em] text-amber-400 font-bold">
              Portfolio Stewardship
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">
              {isEditing ? 'Edit Property Listing' : 'Add New Property Listing'}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Configure architectural specifications, valuation, photography, and verified ownership.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-6 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs font-semibold">
              {error}
            </div>
          )}

          {/* Section 1: Basic Info */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-3 flex items-center gap-1.5">
              <Home className="w-3.5 h-3.5" />
              General Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Property Name / Title *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Villa Bellissima Waterfront Sanctuary"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">City / Region *</label>
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  placeholder="Enter city or region"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Full Street Address</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Enter complete property address"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Price (INR ₹) *</label>
                <div className="relative">
                  <IndianRupee className="w-4 h-4 text-amber-400 absolute left-3 top-3" />
                  <input
                    type="number"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    placeholder="25000000"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Property Type *</label>
                <select
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400 font-medium"
                >
                  <option value="Villa">Villa (Luxury Estate)</option>
                  <option value="Apartment">Apartment (Penthouse / Condominium)</option>
                  <option value="House">House (Contemporary / Craftsman)</option>
                  <option value="Commercial">Commercial (Corporate Plaza / Hub)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Interactive Location Map */}
          <div className="border-t border-emerald-900/60 pt-5">
            <OpenStreetMapLocationPicker
              latitude={formData.latitude}
              longitude={formData.longitude}
              address={formData.address}
              location={formData.location}
              onSelectLocation={handleMapLocationSelect}
            />
          </div>

          {/* Section 3: Specifications */}
          <div className="border-t border-emerald-900/60 pt-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-3 flex items-center gap-1.5">
              <Maximize2 className="w-3.5 h-3.5" />
              Specifications &amp; Availability
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Bedrooms / Suites</label>
                <input
                  type="number"
                  min="0"
                  value={formData.bedrooms}
                  onChange={(e) => setFormData({ ...formData, bedrooms: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Bathrooms</label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={formData.bathrooms}
                  onChange={(e) => setFormData({ ...formData, bathrooms: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Area (sq. ft.)</label>
                <input
                  type="number"
                  value={formData.area_sqft}
                  onChange={(e) => setFormData({ ...formData, area_sqft: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Availability Status</label>
                <select
                  value={formData.availability}
                  onChange={(e) => setFormData({ ...formData, availability: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="Available">Available</option>
                  <option value="Under Offer">Under Offer</option>
                  <option value="Sold">Sold</option>
                  <option value="Rented">Rented</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Owner Link */}
          {!isOwnerUser && (
            <div className="border-t border-emerald-900/60 pt-5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-3 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />
                Verified Ownership
              </h4>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Property Owner</label>
                <select
                  value={formData.owner_id}
                  onChange={(e) => setFormData({ ...formData, owner_id: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="">Select Property Owner</option>
                  {owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.name} {owner.email ? `(${owner.email})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Section 4: Media */}
          <div className="border-t border-emerald-900/60 pt-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-3 flex items-center gap-1.5">
              <Image className="w-3.5 h-3.5" />
              Property Photography &amp; Media
            </h4>

            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <div className="w-full sm:w-44 h-28 rounded-2xl overflow-hidden bg-[#040e0b] border border-emerald-900/80 shrink-0 relative">
                {showPreview ? (
                  <img
                    src={resolvedPreviewUrl}
                    alt="Preview"
                    onError={() => setPreviewFailedUrl(resolvedPreviewUrl)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 text-[11px] px-2 text-center">
                    <ImageOff className="w-5 h-5 text-amber-400/60 mb-1" />
                    <span>{resolvedPreviewUrl ? 'Invalid image URL' : 'No Image'}</span>
                  </div>
                )}
                {uploadingImage && (
                  <div className="absolute inset-0 bg-black/75 flex items-center justify-center text-amber-300 text-xs font-bold">
                    Uploading...
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-3 w-full">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Upload property photos (single or multiple JPG, PNG, WebP up to 10MB each):
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={uploadingImage}
                    onChange={handleFileUpload}
                    className="block w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-400 file:text-slate-950 hover:file:bg-amber-300 cursor-pointer disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Or direct cover Image URL:</label>
                  <input
                    type="url"
                    value={formData.image}
                    onChange={(e) => {
                      setPreviewFailedUrl(null);
                      setFormData({ ...formData, image: e.target.value });
                    }}
                    placeholder="https://example.com/villa.jpg"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  {isKnownNonImagePageUrl(formData.image) && (
                    <p className="text-[11px] text-amber-300 mt-1">
                      This URL points to a web viewer page instead of a direct image file. Upload a JPG/PNG/WebP photo above for reliable rendering.
                    </p>
                  )}
                  {resolvedPreviewUrl && previewFailedUrl === resolvedPreviewUrl && (
                    <p className="text-[11px] text-amber-300 mt-1">
                      This URL does not resolve to a loadable image file. Please paste a direct image URL or upload a photo.
                    </p>
                  )}
                </div>

                {Array.isArray(formData.images) && formData.images.length > 0 && (
                  <div>
                    <span className="block text-[11px] font-semibold text-emerald-300 mb-1.5">
                      Uploaded Gallery Photos ({formData.images.length})
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {formData.images.map((imgUrl, idx) => (
                        <div
                          key={`${imgUrl}-${idx}`}
                          className="relative w-14 h-12 rounded-lg overflow-hidden border border-emerald-800 bg-[#040e0b]"
                        >
                          <img src={imgUrl} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => handleRemoveGalleryImage(imgUrl)}
                            title="Remove photo"
                            className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/80 text-rose-300 hover:text-white cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 5: Description & Amenities */}
          <div className="border-t border-emerald-900/60 pt-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-3">
              Description &amp; Highlights
            </h4>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Property Description</label>
                <textarea
                  rows={3}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe the architectural nuances, views, materials, and private amenities..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Amenities &amp; Features (Comma separated)
                </label>
                <input
                  type="text"
                  value={formData.amenities}
                  onChange={(e) => setFormData({ ...formData, amenities: e.target.value })}
                  placeholder="Infinity Pool, Wine Cellar, Private Dock, Smart Home"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#040e0b] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              {!isOwnerUser && (
                <div className="flex items-center gap-2.5 pt-1">
                  <input
                    type="checkbox"
                    id="featured-check"
                    checked={formData.featured}
                    onChange={(e) => setFormData({ ...formData, featured: e.target.checked })}
                    className="w-4 h-4 rounded accent-amber-400 cursor-pointer"
                  />
                  <label htmlFor="featured-check" className="text-xs font-bold text-slate-200 cursor-pointer">
                    Mark as Featured Estate (highlighted on public showcase)
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="pt-6 border-t border-emerald-900/60 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-semibold text-slate-300 hover:text-white hover:bg-white/5 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 text-sm font-extrabold text-slate-950 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 rounded-xl transition-all shadow-lg cursor-pointer"
            >
              {isEditing ? 'Save Changes' : 'Publish Property'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
