import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Mail, Phone, MapPin, Send, Clock } from 'lucide-react';

export const ContactSection = () => {
  const { addToast } = useApp();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    interest: 'General Inquiry',
    message: '',
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) {
      addToast({
        type: 'error',
        title: 'Missing Details',
        message: 'Please fill in your name, email, and message.',
      });
      return;
    }

    addToast({
      type: 'warning',
      title: 'Inquiry Not Submitted',
      message: `Thank you ${formData.name}. Direct contact inquiries are not connected to a support table yet. Please schedule a tour through the Properties catalog.`,
    });
  };

  return (
    <section className="py-24 bg-[#03120e] text-white relative overflow-hidden border-t border-emerald-900/50" id="contact">
      <div className="absolute -bottom-24 right-0 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-start">
          {/* Left Info */}
          <div className="space-y-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.22em] text-amber-400 block mb-2.5">
                Private Concierge
              </span>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
                Connect with Our <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-amber-400 to-amber-500">
                  Executive Concierge.
                </span>
              </h2>
              <p className="mt-4 text-sm text-slate-300 leading-relaxed font-light">
                Whether you are exploring a private estate acquisition, onboarding an architectural property as a verified owner, or coordinating a viewing, our platform team is ready to assist.
              </p>
            </div>

            <div className="space-y-4 pt-2">
              <div className="flex items-start gap-4 p-4 rounded-2xl bg-[#061c16]/90 border border-emerald-900/70">
                <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Business Address</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Business address has not been configured.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-2xl bg-[#061c16]/90 border border-emerald-900/70">
                <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Phone className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Contact Number</h4>
                  <p className="text-xs text-slate-400 mt-1">Phone number has not been configured.</p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-2xl bg-[#061c16]/90 border border-emerald-900/70">
                <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Email Contact</h4>
                  <p className="text-xs text-slate-400 mt-1">Email address has not been configured.</p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-2xl bg-[#061c16]/90 border border-emerald-900/70">
                <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Business Hours</h4>
                  <p className="text-xs text-slate-400 mt-1">Business hours have not been configured.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Form */}
          <div className="luxury-card rounded-3xl p-8 sm:p-10 relative">
            <h3 className="font-display text-2xl font-bold text-white mb-2">Request a Confidential Briefing</h3>
            <p className="text-xs text-slate-400 mb-6">
              Share your requirements with our executive team regarding any estate or owner onboarding inquiry.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Enter your full name"
                  className="w-full px-4 py-3 rounded-xl bg-[#030b09] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="name@domain.com"
                    className="w-full px-4 py-3 rounded-xl bg-[#030b09] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+1 (555) 000-0000"
                    className="w-full px-4 py-3 rounded-xl bg-[#030b09] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Inquiry Topic
                </label>
                <select
                  value={formData.interest}
                  onChange={(e) => setFormData({ ...formData, interest: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-[#030b09] border border-emerald-900/80 text-sm text-white focus:outline-none focus:border-amber-400 transition-colors cursor-pointer"
                >
                  <option value="General Inquiry">General Property Inquiry</option>
                  <option value="Buy Waterfront Villa">Purchasing a Waterfront Villa</option>
                  <option value="Buy Skyline Penthouse">Purchasing a Skyline Penthouse</option>
                  <option value="Commercial Acquisition">Commercial &amp; Office Campus</option>
                  <option value="List My Property">Owner Portfolio Onboarding</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Your Requirements &amp; Message *
                </label>
                <textarea
                  rows={4}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder="Detail preferred location, specifications, timing, and any specific questions..."
                  className="w-full px-4 py-3 rounded-xl bg-[#030b09] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors resize-none"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-sm shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                <Send className="w-4 h-4" />
                <span>Submit Confidential Request</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};
