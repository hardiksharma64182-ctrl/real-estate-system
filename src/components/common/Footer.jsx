import React from 'react';
import { useApp } from '../../context/AppContext';
import { Building2, Mail, Phone, MapPin, ArrowUp, ShieldCheck, Award } from 'lucide-react';

export const Footer = () => {
  const { setActiveTab } = useApp();
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-[#030907] text-slate-300 border-t border-emerald-900/50">
      {/* Top Banner */}
      <div className="border-b border-emerald-950/90 bg-gradient-to-r from-[#041410] via-[#072019] to-[#041410]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-9">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-semibold text-white tracking-wide">
                  Architectural Distinction &amp; Verified Stewardship
                </h3>
                <p className="text-xs sm:text-sm text-slate-400">
                  Connecting verified property owners directly with discerning buyers on one private platform.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10">
          {/* Brand Summary */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xl font-black tracking-tight text-white">LUXE</span>
                  <span className="text-xl font-light tracking-[0.22em] text-amber-400">ESTATE</span>
                </div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-emerald-400/70 font-semibold">
                  Private Realty Portfolio
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
              Connecting discerning buyers and verified property owners with curated estates, transparent scheduling, and executive portfolio governance.
            </p>

            <div className="flex items-center gap-3 pt-2 text-xs text-slate-400">
              <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                <ShieldCheck className="w-4 h-4" /> Verified Owners
              </span>
              <span className="text-slate-600">•</span>
              <span>Private Buyer Access</span>
            </div>
          </div>

          {/* Platform Links */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-4">Platform</h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  onClick={() => { setActiveTab('home'); scrollToTop(); }}
                  className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Home Showcase
                </button>
              </li>
              <li>
                <button
                  onClick={() => { setActiveTab('properties'); scrollToTop(); }}
                  className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Properties Catalog
                </button>
              </li>
              <li>
                <button
                  onClick={() => { setActiveTab('owners'); scrollToTop(); }}
                  className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Verified Owners
                </button>
              </li>
              <li>
                <button
                  onClick={() => { setActiveTab('customers'); scrollToTop(); }}
                  className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Buyer Directory
                </button>
              </li>
              <li>
                <button
                  onClick={() => { setActiveTab('admin'); scrollToTop(); }}
                  className="text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Admin Console
                </button>
              </li>
            </ul>
          </div>

          {/* Portfolio Categories */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-4">Portfolio</h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li className="hover:text-amber-300 cursor-pointer transition-colors" onClick={() => { setActiveTab('properties'); scrollToTop(); }}>
                Waterfront Villas
              </li>
              <li className="hover:text-amber-300 cursor-pointer transition-colors" onClick={() => { setActiveTab('properties'); scrollToTop(); }}>
                Skyline Penthouses
              </li>
              <li className="hover:text-amber-300 cursor-pointer transition-colors" onClick={() => { setActiveTab('properties'); scrollToTop(); }}>
                Architectural Residences
              </li>
              <li className="hover:text-amber-300 cursor-pointer transition-colors" onClick={() => { setActiveTab('properties'); scrollToTop(); }}>
                Grade-A Commercial Hubs
              </li>
            </ul>
          </div>

          {/* Headquarters */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-4">Headquarters</h4>
            <div className="space-y-3 text-sm text-slate-400">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>Headquarters details have not been configured.</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Phone number not configured</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Email address not configured</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright */}
        <div className="mt-12 pt-8 border-t border-emerald-950 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>&copy; {new Date().getFullYear()} LUXE ESTATE. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <span>Admin • Owner • Buyer Platform</span>
            <button
              onClick={scrollToTop}
              className="p-2 rounded-xl bg-[#071813] border border-emerald-900/60 text-slate-400 hover:text-amber-300 hover:border-amber-400/40 transition-colors cursor-pointer"
              title="Back to top"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
