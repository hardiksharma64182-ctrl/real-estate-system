import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { PropertyCard } from './PropertyCard';
import { PropertyFormModal } from './PropertyFormModal';
import { PropertyDetailsModal } from './PropertyDetailsModal';
import { ConfirmModal } from '../common/ConfirmModal';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import { StatusBadge, TypeBadge } from '../common/Badge';
import {
  Search,
  Plus,
  LayoutGrid,
  List,
  RotateCcw,
  Building,
  Calendar,
  Eye,
  Edit2,
  Trash2,
} from 'lucide-react';

export const PropertiesPage = () => {
  const {
    properties,
    deleteProperty,
    searchFilters,
    setSearchFilters,
    setSelectedProperty,
    setBookingProperty,
    currentUser,
  } = useApp();

  const [viewMode, setViewMode] = useState('grid');
  const [searchTerm, setSearchTerm] = useState(searchFilters.keyword || '');
  const [selectedLocation, setSelectedLocation] = useState(searchFilters.location || '');
  const [selectedType, setSelectedType] = useState(searchFilters.type || '');
  const [selectedAvailability, setSelectedAvailability] = useState('');
  const [selectedBudget, setSelectedBudget] = useState(searchFilters.budget || '');
  const [minBeds, setMinBeds] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [propertyToEdit, setPropertyToEdit] = useState(null);
  const [propertyToDelete, setPropertyToDelete] = useState(null);

  React.useEffect(() => {
    if (searchFilters.location) setSelectedLocation(searchFilters.location);
    if (searchFilters.type) setSelectedType(searchFilters.type);
    if (searchFilters.budget) setSelectedBudget(searchFilters.budget);
  }, [searchFilters]);

  const locationsList = useMemo(() => {
    const set = new Set();
    properties.forEach((p) => {
      if (p.location) set.add(p.location.split(',')[0].trim());
    });
    return Array.from(set);
  }, [properties]);

  const filteredProperties = useMemo(() => {
    return properties
      .filter((p) => {
        if (searchTerm) {
          const term = searchTerm.toLowerCase();
          const matchName = p.name?.toLowerCase().includes(term);
          const matchLoc = p.location?.toLowerCase().includes(term);
          const matchAddr = p.address?.toLowerCase().includes(term);
          const matchDesc = p.description?.toLowerCase().includes(term);
          if (!matchName && !matchLoc && !matchAddr && !matchDesc) return false;
        }

        if (selectedLocation) {
          if (!p.location?.toLowerCase().includes(selectedLocation.toLowerCase())) return false;
        }

        if (selectedType && selectedType !== 'All') {
          if (p.type?.toLowerCase() !== selectedType.toLowerCase()) return false;
        }

        if (selectedAvailability && selectedAvailability !== 'All') {
          if (p.availability?.toLowerCase() !== selectedAvailability.toLowerCase()) return false;
        }

        if (minBeds) {
          if (p.bedrooms < Number(minBeds)) return false;
        }

        if (selectedBudget) {
          if (selectedBudget === 'under2m' && p.price >= 2000000) return false;
          if (selectedBudget === '2m-4m' && (p.price < 2000000 || p.price > 4000000)) return false;
          if (selectedBudget === '4m-8m' && (p.price < 4000000 || p.price > 8000000)) return false;
          if (selectedBudget === 'over8m' && p.price < 8000000) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price-asc') return a.price - b.price;
        if (sortBy === 'price-desc') return b.price - a.price;
        if (sortBy === 'area-desc') return b.area_sqft - a.area_sqft;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
  }, [
    properties,
    searchTerm,
    selectedLocation,
    selectedType,
    selectedAvailability,
    selectedBudget,
    minBeds,
    sortBy,
  ]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedLocation('');
    setSelectedType('');
    setSelectedAvailability('');
    setSelectedBudget('');
    setMinBeds('');
    setSortBy('newest');
    setSearchFilters({ location: '', type: '', budget: '', keyword: '' });
  };

  const handleOpenAddModal = () => {
    setPropertyToEdit(null);
    setFormModalOpen(true);
  };

  const handleOpenEditModal = (prop) => {
    setPropertyToEdit(prop);
    setFormModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (propertyToDelete) {
      await deleteProperty(propertyToDelete.id);
      setPropertyToDelete(null);
    }
  };

  const isAdmin = currentUser?.role === 'admin';
  const isOwner = currentUser?.role === 'owner' && Boolean(currentUser?.owner_id);
  const canAddProperty = isAdmin || isOwner;
  const canManageProperty = (prop) =>
    isAdmin || (isOwner && String(prop?.owner_id) === String(currentUser?.owner_id));

  return (
    <div className="min-h-screen bg-[#060f0c] text-white py-10 sm:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-emerald-900/60">
          <div>
            <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
              Portfolio Catalog
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight mt-1">
              Luxury Properties
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
              Showing {filteredProperties.length} of {properties.length} verified estates in real time.
            </p>
          </div>

          {canAddProperty && (
            <button
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-sm shadow-lg transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Property</span>
            </button>
          )}
        </div>

        {/* Filter & Search Bar */}
        <div className="mt-8 luxury-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by estate title, city, street address, or architectural keyword..."
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#040d0a] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-all"
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto justify-end">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3.5 py-2.5 rounded-2xl bg-[#040d0a] border border-emerald-900/80 text-xs font-semibold text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                <option value="newest">Sort: Newest First</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="area-desc">Area: Largest Sq. Ft.</option>
              </select>

              <div className="flex bg-[#040d0a] p-1 rounded-2xl border border-emerald-900/70">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-2 rounded-xl transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`p-2 rounded-xl transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Table View"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Detailed Filters Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-emerald-900/60">
            <div>
              <label className="block text-[10px] uppercase font-bold tracking-wider text-amber-400/90 mb-1.5">
                City / Region
              </label>
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-[#040d0a] border border-emerald-900/80 text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                <option value="">All Locations</option>
                {locationsList.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold tracking-wider text-amber-400/90 mb-1.5">
                Property Type
              </label>
              <select
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-[#040d0a] border border-emerald-900/80 text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                <option value="">All Types</option>
                <option value="Villa">Villa</option>
                <option value="Apartment">Apartment</option>
                <option value="House">House</option>
                <option value="Commercial">Commercial</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold tracking-wider text-amber-400/90 mb-1.5">
                Availability
              </label>
              <select
                value={selectedAvailability}
                onChange={(e) => setSelectedAvailability(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-[#040d0a] border border-emerald-900/80 text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                <option value="">All Statuses</option>
                <option value="Available">Available</option>
                <option value="Under Offer">Under Offer</option>
                <option value="Sold">Sold</option>
                <option value="Rented">Rented</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] uppercase font-bold tracking-wider text-amber-400/90 mb-1.5">
                Budget
              </label>
              <select
                value={selectedBudget}
                onChange={(e) => setSelectedBudget(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-[#040d0a] border border-emerald-900/80 text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                <option value="">Any Budget</option>
                <option value="under2m">Under $2M</option>
                <option value="2m-4m">$2M - $4M</option>
                <option value="4m-8m">$4M - $8M</option>
                <option value="over8m">$8M+</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[10px] uppercase font-bold tracking-wider text-amber-400/90 mb-1.5">
                  Min Beds
                </label>
                <select
                  value={minBeds}
                  onChange={(e) => setMinBeds(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-[#040d0a] border border-emerald-900/80 text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="">Any</option>
                  <option value="2">2+ Beds</option>
                  <option value="3">3+ Beds</option>
                  <option value="4">4+ Beds</option>
                  <option value="5">5+ Beds</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleResetFilters}
                className="p-2.5 rounded-xl border border-emerald-900/80 bg-[#040d0a] hover:border-amber-400 text-slate-300 hover:text-amber-300 transition-colors cursor-pointer"
                title="Reset all filters"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Results */}
        <div className="mt-8">
          {filteredProperties.length === 0 ? (
            <div className="text-center py-20 luxury-card rounded-3xl p-8">
              <Building className="w-12 h-12 text-amber-400/60 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-white">No properties match your filters</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Try widening your price range, clearing location restrictions, or resetting filters.
              </p>
              <button
                onClick={handleResetFilters}
                className="mt-5 px-5 py-2.5 bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 rounded-xl text-xs font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredProperties.map((prop) => (
                <PropertyCard
                  key={prop.id}
                  property={prop}
                  onEdit={handleOpenEditModal}
                  onDelete={(p) => setPropertyToDelete(p)}
                />
              ))}
            </div>
          ) : (
            <div className="luxury-card rounded-3xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#040d0a] text-amber-400 uppercase text-[10px] font-bold tracking-wider border-b border-emerald-900/60">
                    <tr>
                      <th className="px-6 py-4">Property</th>
                      <th className="px-6 py-4">Location</th>
                      <th className="px-6 py-4">Type</th>
                      <th className="px-6 py-4">Specs</th>
                      <th className="px-6 py-4">Price</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-950/80">
                    {filteredProperties.map((prop) => {
                      const tableThumb = getPrimaryPropertyImage(prop);
                      return (
                      <tr key={prop.id} className="hover:bg-emerald-950/35 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            {tableThumb ? (
                              <img
                                src={tableThumb}
                                alt={prop.name}
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                                className="w-14 h-12 rounded-xl object-cover shrink-0 border border-emerald-900/70 bg-[#040d0a]"
                              />
                            ) : (
                              <div className="w-14 h-12 rounded-xl bg-[#040d0a] border border-emerald-900/70 flex items-center justify-center shrink-0">
                                <Building className="w-5 h-5 text-slate-500" />
                              </div>
                            )}
                            <div>
                              <p
                                onClick={() => setSelectedProperty(prop)}
                                className="font-bold text-white hover:text-amber-300 cursor-pointer line-clamp-1"
                              >
                                {prop.name}
                              </p>
                              <span className="text-[11px] text-slate-400 font-mono">
                                ID: {prop.id}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-300 font-medium whitespace-nowrap">
                          {prop.location}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <TypeBadge type={prop.type} className="bg-black/60 text-white border-emerald-800" />
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-300 whitespace-nowrap">
                          {prop.bedrooms} bds • {prop.bathrooms} ba • {formatNumber(prop.area_sqft)} sqft
                        </td>
                        <td className="px-6 py-4 font-bold text-amber-300 whitespace-nowrap">
                          {formatCurrency(prop.price)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <StatusBadge status={prop.availability} />
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setSelectedProperty(prop)}
                              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
                              title="View Details"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setBookingProperty(prop)}
                              disabled={prop.availability === 'Sold'}
                              className="p-1.5 text-amber-400 hover:text-amber-300 rounded-lg hover:bg-amber-500/10 disabled:opacity-40 cursor-pointer"
                              title="Book Tour"
                            >
                              <Calendar className="w-4 h-4" />
                            </button>
                            {canManageProperty(prop) && (
                              <>
                                <button
                                  onClick={() => handleOpenEditModal(prop)}
                                  className="p-1.5 text-slate-400 hover:text-amber-300 rounded-lg hover:bg-amber-500/10 cursor-pointer"
                                  title="Edit"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setPropertyToDelete(prop)}
                                  className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 cursor-pointer"
                                  title="Delete"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <PropertyFormModal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        initialData={propertyToEdit}
      />

      <PropertyDetailsModal
        onEdit={handleOpenEditModal}
        onDelete={(p) => setPropertyToDelete(p)}
      />

      <ConfirmModal
        isOpen={Boolean(propertyToDelete)}
        title="Delete Property Listing"
        message={`Are you sure you want to remove "${propertyToDelete?.name}"? This action removes the listing from the database.`}
        confirmText="Yes, Delete Property"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setPropertyToDelete(null)}
      />
    </div>
  );
};
