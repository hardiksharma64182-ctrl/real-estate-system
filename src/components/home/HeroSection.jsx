import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Search,
  MapPin,
  Home,
  DollarSign,
  ArrowRight,
  ShieldCheck,
  Building2,
  Users,
  UserCheck,
  Loader2,
} from 'lucide-react';

export const HeroSection = () => {
  const {
    setActiveTab,
    setSearchFilters,
    properties,
    owners,
    platformStats,
    isLoading,
  } = useApp();

  const [location, setLocation] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [budget, setBudget] = useState('');

  const locations = [...new Set(
    properties.map((property) => property.location).filter(Boolean)
  )].sort();

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchFilters({
      location,
      type: propertyType,
      budget,
      keyword: '',
    });
    setActiveTab('properties');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const totalPropertiesCount = platformStats?.totalProperties ?? properties.length;
  const registeredOwnersCount = platformStats?.registeredOwners ?? owners.length;
  const registeredBuyersCount = platformStats?.registeredBuyers;
  const statsLoading = isLoading || platformStats?.loading;

  return (
    <section className="relative bg-[#03100c] text-white overflow-hidden">
      {/* Background Architectural Villa Layer */}
      <div className="absolute inset-0 z-0">
        <img
          src="https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=2000&q=85"
          alt="Luxury Architectural Villa"
          className="w-full h-full object-cover object-center opacity-35 scale-105 transition-transform duration-1000 ease-out"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#03100c]/85 via-[#031510]/70 to-[#04100d]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#020b08]/95 via-[#031510]/65 to-transparent" />
        <div className="absolute -top-24 right-1/4 w-[28rem] h-[28rem] rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 w-[26rem] h-[26rem] rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-24 lg:pt-28 lg:pb-32">
        <div className="max-w-3xl">
          {/* Prestige Pill */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-950/80 border border-amber-400/35 text-amber-300 text-xs font-semibold mb-7 backdrop-blur-md shadow-lg">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span className="tracking-wider uppercase text-[11px]">
              Verified Owners &amp; Private Buyer Platform
            </span>
          </div>

          {/* Editorial Headline */}
          <h1 className="font-display text-4xl sm:text-6xl lg:text-[4.25rem] font-bold tracking-tight text-white leading-[1.06]">
            Architectural Sanctuaries, <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-amber-400 to-amber-500">
              Reserved for the Discerning.
            </span>
          </h1>

          <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl font-light">
            Explore curated waterfront villas, skyline penthouses, and flagship commercial estates.
            Connect directly with verified property owners and schedule private viewings seamlessly.
          </p>
        </div>

        {/* Glassmorphic Luxury Search Panel */}
        <div className="mt-10 max-w-5xl luxury-glass rounded-3xl p-4 sm:p-6 shadow-[0_28px_70px_-15px_rgba(0,0,0,0.8)]">
          <form onSubmit={handleSearch}>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 sm:gap-4 items-center">
              {/* Location Filter */}
              <div className="p-3 rounded-2xl bg-black/30 hover:bg-black/45 border border-white/10 transition-colors">
                <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300 mb-1.5 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  Location
                </label>
                <select
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer [&>option]:bg-[#061813] [&>option]:text-white"
                >
                  <option value="">All Locations</option>
                  {locations.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              {/* Property Type Filter */}
              <div className="p-3 rounded-2xl bg-black/30 hover:bg-black/45 border border-white/10 transition-colors">
                <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300 mb-1.5 flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-amber-400" />
                  Property Type
                </label>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer [&>option]:bg-[#061813] [&>option]:text-white"
                >
                  <option value="">All Categories</option>
                  <option value="Villa">Luxury Villa</option>
                  <option value="Apartment">Skyline Penthouse / Apartment</option>
                  <option value="House">Architectural House</option>
                  <option value="Commercial">Commercial Estate</option>
                </select>
              </div>

              {/* Budget Range Filter */}
              <div className="p-3 rounded-2xl bg-black/30 hover:bg-black/45 border border-white/10 transition-colors">
                <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300 mb-1.5 flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-amber-400" />
                  Budget Range
                </label>
                <select
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer [&>option]:bg-[#061813] [&>option]:text-white"
                >
                  <option value="">Any Investment</option>
                  <option value="under2m">Under $2,000,000</option>
                  <option value="2m-4m">$2,000,000 - $4,000,000</option>
                  <option value="4m-8m">$4,000,000 - $8,000,000</option>
                  <option value="over8m">$8,000,000+</option>
                </select>
              </div>

              {/* Find Properties CTA */}
              <div className="pt-1 md:pt-0">
                <button
                  type="submit"
                  className="w-full h-16 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-sm rounded-2xl transition-all shadow-xl shadow-amber-500/20 flex items-center justify-center gap-2 group cursor-pointer"
                >
                  <Search className="w-4 h-4 text-slate-950 group-hover:scale-110 transition-transform" />
                  <span>Find Properties</span>
                  <ArrowRight className="w-4 h-4 text-slate-950 group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Live Platform Statistics (Strictly 3 Metrics: Properties, Registered Owners, Registered Buyers) */}
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-5 max-w-4xl">
          <div className="p-5 rounded-2xl bg-black/35 border border-emerald-800/60 backdrop-blur-md flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {statsLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-amber-400 my-1" />
                ) : (
                  totalPropertiesCount
                )}
              </div>
              <div className="text-[11px] uppercase tracking-[0.16em] text-slate-300 font-semibold mt-0.5">
                Properties
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-black/35 border border-emerald-800/60 backdrop-blur-md flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-black text-amber-300 tracking-tight">
                {statsLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-amber-400 my-1" />
                ) : (
                  registeredOwnersCount
                )}
              </div>
              <div className="text-[11px] uppercase tracking-[0.16em] text-slate-300 font-semibold mt-0.5">
                Registered Owners
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-black/35 border border-emerald-800/60 backdrop-blur-md flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div
                className="text-2xl sm:text-3xl font-black text-white tracking-tight"
                title={
                  registeredBuyersCount === null
                    ? 'Apply get_public_platform_stats() RPC migration to display public buyer count'
                    : 'Verified registered buyers in Supabase'
                }
              >
                {statsLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-amber-400 my-1" />
                ) : registeredBuyersCount !== null ? (
                  registeredBuyersCount
                ) : (
                  '—'
                )}
              </div>
              <div className="text-[11px] uppercase tracking-[0.16em] text-slate-300 font-semibold mt-0.5">
                Registered Buyers
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
