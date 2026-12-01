import React from 'react';
import { useApp } from '../../context/AppContext';
import { MapPin, ArrowRight } from 'lucide-react';

export const PopularLocations = () => {
  const { setActiveTab, setSearchFilters, properties = [] } = useApp();

  const locationGroups = Object.values(
    properties.reduce((groups, property) => {
      const name = (property.location || '').trim();
      if (!name) return groups;

      if (!groups[name]) {
        groups[name] = {
          name,
          count: 0,
          image:
            property.image_url ||
            property.image ||
            property.photo ||
            (Array.isArray(property.images) ? property.images[0] : ''),
        };
      }

      groups[name].count += 1;

      if (!groups[name].image) {
        groups[name].image =
          property.image_url ||
          property.image ||
          property.photo ||
          (Array.isArray(property.images) ? property.images[0] : '');
      }

      return groups;
    }, {})
  );

  const handleSelectLocation = (name) => {
    setSearchFilters((prev) => ({ ...prev, location: name }));
    setActiveTab('properties');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section className="py-24 bg-[#040a08] text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400 block mb-2.5">
              Prime Destinations
            </span>
            <h2 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight">
              Iconic Portfolio Locations
            </h2>
            <p className="mt-3 text-sm text-slate-400 max-w-xl">
              Discover coveted enclaves derived directly from active owner listings on LUXE ESTATE.
            </p>
          </div>

          <button
            onClick={() => {
              setActiveTab('properties');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2 text-xs uppercase tracking-wider font-bold text-amber-300 hover:text-amber-200 transition-colors cursor-pointer group"
          >
            <span>View Full Catalog</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>

        {locationGroups.length === 0 ? (
          <div className="text-center py-16 rounded-3xl border border-emerald-900/60 bg-[#081511]">
            <MapPin className="w-10 h-10 mx-auto text-amber-400/70 mb-3" />
            <h3 className="text-lg font-bold text-white">No Locations Available Yet</h3>
            <p className="text-sm text-slate-400 mt-2">
              Destinations will appear automatically once properties are published.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {locationGroups.map((loc) => (
              <div
                key={loc.name}
                onClick={() => handleSelectLocation(loc.name)}
                className="group relative h-76 rounded-3xl overflow-hidden cursor-pointer border border-emerald-900/60 hover:border-amber-400/50 shadow-2xl transition-all duration-300 bg-[#081712]"
              >
                {loc.image && (
                  <img
                    src={loc.image}
                    alt={loc.name}
                    className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:scale-110 transition-transform duration-700"
                    loading="lazy"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-[#020907] via-[#04140f]/45 to-transparent" />

                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between text-white">
                  <div>
                    <h3 className="font-display text-2xl font-bold tracking-wide group-hover:text-amber-300 transition-colors">
                      {loc.name}
                    </h3>
                    <p className="text-xs text-emerald-300/80 flex items-center gap-1.5 mt-1">
                      <MapPin className="w-3.5 h-3.5 text-amber-400" />
                      Active verified listings
                    </p>
                  </div>
                  <div className="px-3.5 py-2 rounded-2xl bg-black/60 backdrop-blur-md border border-amber-400/30 text-right">
                    <p className="text-lg font-black text-amber-400 leading-none">{loc.count}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-300 mt-1">Estates</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
