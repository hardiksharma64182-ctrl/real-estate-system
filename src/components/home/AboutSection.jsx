import React from 'react';
import { useApp } from '../../context/AppContext';
import { Sparkles, CheckCircle2, ArrowRight } from 'lucide-react';

export const AboutSection = () => {
  const { setActiveTab } = useApp();

  const values = [
    {
      title: 'Verified Owner Listings',
      desc: 'Every property is published directly by verified title holders or executive administrators.',
    },
    {
      title: 'Direct Owner Stewardship',
      desc: 'Owners manage asset pricing, availability, map coordinates, and incoming showing requests in real time.',
    },
    {
      title: 'Private Tour Concierge',
      desc: 'Discerning buyers schedule preferred walkthrough slots and track approval status effortlessly.',
    },
    {
      title: 'Executive Governance',
      desc: 'Unified administration across properties, verified owners, registered buyers, and scheduled bookings.',
    },
  ];

  return (
    <section className="py-24 bg-gradient-to-b from-[#041410] via-[#061c16] to-[#040d0b] text-white overflow-hidden relative border-y border-emerald-900/50">
      <div className="absolute top-0 right-1/4 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <div className="relative">
            <div className="relative rounded-3xl overflow-hidden shadow-2xl border border-emerald-800/70 aspect-[4/3]">
              <img
                src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=85"
                alt="Architectural Luxury Residence"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#030d0a]/80 via-transparent to-transparent" />
            </div>

            <div className="absolute -bottom-7 -right-3 sm:right-6 luxury-glass p-5 rounded-2xl shadow-2xl max-w-xs">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-base font-black text-white">Three-Role Architecture</div>
                  <div className="text-xs text-emerald-300">Admin • Owner • Buyer</div>
                </div>
              </div>
              <p className="mt-2.5 text-xs text-slate-300 leading-relaxed">
                Direct transparency between property owners and qualified buyers with executive oversight.
              </p>
            </div>
          </div>

          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-400/30 text-amber-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span className="uppercase tracking-widest text-[11px]">About LUXE ESTATE</span>
            </div>

            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1]">
              Direct Prestige Between <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-amber-400 to-amber-500">
                Verified Owners &amp; Buyers.
              </span>
            </h2>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed font-light">
              LUXE ESTATE brings curated property portfolios, verified ownership records, private buyer profiles, and real-time tour scheduling together inside a single cloud-native platform.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3">
              {values.map((v) => (
                <div
                  key={v.title}
                  className="p-4 rounded-2xl bg-[#071e18]/80 border border-emerald-900/70 hover:border-amber-400/40 transition-colors"
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                    <h4 className="text-sm font-bold text-white">{v.title}</h4>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{v.desc}</p>
                </div>
              ))}
            </div>

            <div className="pt-4 flex items-center gap-4 flex-wrap">
              <button
                onClick={() => {
                  setActiveTab('properties');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 text-sm font-extrabold shadow-lg transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>Explore Portfolio</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  setActiveTab('owners');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-6 py-3.5 rounded-xl bg-[#09211a] border border-emerald-800 hover:border-amber-400/40 text-slate-100 text-sm font-semibold transition-all cursor-pointer"
              >
                Verified Owners
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
