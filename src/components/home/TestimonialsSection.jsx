import React from 'react';
import { MessageSquareQuote } from 'lucide-react';

export const TestimonialsSection = () => {
  return (
    <section className="py-24 bg-[#040a08] text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-xs font-bold uppercase tracking-[0.22em] text-amber-400 block mb-2.5">
            Client Impressions
          </span>
          <h2 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight">
            Trusted by Buyers &amp; Owners
          </h2>
          <p className="mt-3 text-sm text-slate-400">
            Verified buyer and owner testimonials will appear here once published.
          </p>
        </div>

        <div className="max-w-xl mx-auto p-10 rounded-3xl luxury-card border border-dashed border-emerald-800/80 text-center">
          <MessageSquareQuote className="w-10 h-10 text-amber-400/75 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-white">No Reviews Available Yet</h3>
          <p className="text-sm text-slate-400 mt-2">
            Genuine buyer testimonials will be displayed here as soon as verified reviews are received.
          </p>
        </div>
      </div>
    </section>
  );
};
