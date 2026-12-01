import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PropertyCard } from '../properties/PropertyCard';
import { Sparkles, ArrowRight, Building2 } from 'lucide-react';

export const FeaturedSection = () => {
  const { properties, setActiveTab, isLoading } = useApp();
  const [filterType, setFilterType] = useState('All');

  const categories = ['All', 'Villa', 'Apartment', 'House', 'Commercial'];

  const filteredProperties = properties.filter((p) => {
    if (filterType === 'All') return true;
    return p.type?.toLowerCase() === filterType.toLowerCase();
  });

  return (
    <section className="py-24 bg-[#060f0c] border-y border-emerald-950/80 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-400 mb-2.5">
              <Sparkles className="w-4 h-4" />
              <span>Curated Selection</span>
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight">
              Featured Residences &amp; Estates
            </h2>
            <p className="mt-3 text-sm text-slate-400 max-w-xl leading-relaxed">
              Handpicked architectural villas, skyline residences, and flagship commercial hubs listed directly by verified owners.
            </p>
          </div>

          {/* Filter Tabs */}
          <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#091914] rounded-2xl border border-emerald-900/70">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setFilterType(cat)}
                className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  filterType === cat
                    ? 'bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {cat === 'All' ? 'All Estates' : cat}
              </button>
            ))}
          </div>
        </div>

        {/* Properties Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-96 rounded-3xl bg-[#091813] border border-emerald-900/50 animate-pulse"
              />
            ))}
          </div>
        ) : filteredProperties.length === 0 ? (
          <div className="py-16 text-center rounded-3xl bg-[#091813] border border-dashed border-emerald-900/70">
            <Building2 className="w-10 h-10 text-amber-400/70 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-white">No estates in this category yet</h3>
            <p className="text-xs text-slate-400 mt-1">
              Select another category or view the full portfolio catalog.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredProperties.slice(0, 6).map((property) => (
              <PropertyCard
                key={property.id}
                property={property}
                showAdminActions={false}
              />
            ))}
          </div>
        )}

        {/* View All CTA */}
        <div className="mt-16 text-center">
          <button
            onClick={() => {
              setActiveTab('properties');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2.5 px-8 py-4 rounded-2xl bg-[#091e17] hover:bg-[#0c271e] border border-amber-400/40 hover:border-amber-400 text-amber-300 text-sm font-bold shadow-xl transition-all cursor-pointer group"
          >
            <span>Explore All {properties.length} Properties</span>
            <ArrowRight className="w-4 h-4 text-amber-400 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>
      </div>
    </section>
  );
};
