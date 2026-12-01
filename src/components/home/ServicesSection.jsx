import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import {
  Building2,
  CalendarCheck,
  TrendingUp,
  Key,
  ShieldCheck,
  FileCheck2,
  ArrowRight,
} from 'lucide-react';

export const ServicesSection = () => {
  const { setActiveTab } = useApp();
  const navigate = useNavigate();

  const services = [
    {
      icon: Building2,
      title: 'Architectural Acquisitions',
      desc: 'Explore curated residences, waterfront estates, and flagship commercial spaces verified across our portfolio.',
      linkText: 'Browse Estates',
      action: () => setActiveTab('properties'),
    },
    {
      icon: Key,
      title: 'Owner Portfolio Stewardship',
      desc: 'Dedicated tools for verified owners to publish listings, pinpoint map coordinates, update valuations, and review showings.',
      linkText: 'Owner Portal',
      action: () => navigate('/owner/login'),
    },
    {
      icon: CalendarCheck,
      title: 'Private Tour Scheduling',
      desc: 'Streamlined showing requests enabling qualified buyers to book preferred viewing dates and slots directly.',
      linkText: 'Schedule a Tour',
      action: () => setActiveTab('bookings'),
    },
    {
      icon: TrendingUp,
      title: 'Executive Portfolio Analytics',
      desc: 'Real-time oversight of property inventory, owner onboarding, buyer registrations, and booking pipelines.',
      linkText: 'Admin Console',
      action: () => navigate('/admin/login'),
    },
    {
      icon: ShieldCheck,
      title: 'Private Buyer Experience',
      desc: 'Personalized buyer workspace with investment preferences, saved favourites, and real-time tour tracking.',
      linkText: 'Buyer Portal',
      action: () => navigate('/buyer/login'),
    },
    {
      icon: FileCheck2,
      title: 'Commercial Corporate Hubs',
      desc: 'Turnkey discovery of Class-A corporate campuses, executive offices, and modern commercial landmarks.',
      linkText: 'Commercial Listings',
      action: () => setActiveTab('properties'),
    },
  ];

  return (
    <section className="py-24 bg-[#060f0c] border-b border-emerald-950/80 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <span className="text-xs font-bold uppercase tracking-[0.22em] text-amber-400 block mb-2.5">
            Bespoke Capabilities
          </span>
          <h2 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight">
            Our Signature Services
          </h2>
          <p className="mt-3 text-sm text-slate-400 leading-relaxed">
            Purpose-built workflows tailored for verified property owners, private buyers, and portfolio administrators.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {services.map((svc) => {
            const Icon = svc.icon;
            return (
              <div
                key={svc.title}
                className="group p-8 rounded-3xl luxury-card hover:border-amber-400/45 transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between"
              >
                <div>
                  <div className="w-14 h-14 rounded-2xl bg-emerald-950 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-6 group-hover:bg-gradient-to-br group-hover:from-amber-300 group-hover:to-amber-500 group-hover:text-slate-950 transition-all duration-300">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-white mb-2.5">{svc.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{svc.desc}</p>
                </div>

                <div className="mt-6 pt-4 border-t border-emerald-900/60">
                  <button
                    onClick={() => {
                      svc.action();
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 group-hover:text-amber-200 transition-colors cursor-pointer"
                  >
                    <span>{svc.linkText}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
