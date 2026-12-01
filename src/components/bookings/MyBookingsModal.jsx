import React from 'react';
import { useApp } from '../../context/AppContext';
import { formatDate } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import { StatusBadge } from '../common/Badge';
import { X, Calendar, Clock, Building } from 'lucide-react';

export const MyBookingsModal = () => {
  const {
    myBookingsModalOpen,
    setMyBookingsModalOpen,
    bookings,
    properties,
    currentUser,
    setSelectedProperty,
    setActiveTab,
  } = useApp();

  if (!myBookingsModalOpen) return null;

  const userEmail = currentUser?.email?.toLowerCase();
  const userBookings = bookings.filter((b) => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    return (
      (currentUser.id && b.user_id === currentUser.id) ||
      (userEmail && b.customer_email?.toLowerCase() === userEmail)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-[#071611] text-white rounded-3xl shadow-2xl border border-emerald-800/70 overflow-hidden">
        {/* Header */}
        <div className="bg-[#040f0b] border-b border-emerald-900/60 p-6 sm:p-7 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight">Scheduled Property Tours</h2>
              <p className="text-xs text-slate-400">
                {currentUser?.role === 'admin'
                  ? 'All platform buyer bookings (Admin View)'
                  : currentUser
                  ? `Tours requested by ${currentUser.name}`
                  : 'Sign in to view your scheduled private tours'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setMyBookingsModalOpen(false)}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 max-h-[65vh] overflow-y-auto space-y-4">
          {userBookings.length === 0 ? (
            <div className="text-center py-12">
              <Calendar className="w-12 h-12 text-amber-400/60 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">No scheduled visits yet</h3>
              <p className="text-xs text-slate-400 max-w-xs mx-auto mt-1">
                Browse our luxury estates catalog and click &ldquo;Book Tour&rdquo; on any listing to schedule a private walkthrough.
              </p>
              <button
                onClick={() => {
                  setMyBookingsModalOpen(false);
                  setActiveTab('properties');
                }}
                className="mt-5 px-5 py-2.5 bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Explore Properties
              </button>
            </div>
          ) : (
            userBookings.map((b) => {
              const prop = properties.find((p) => p.id === b.property_id);
              const thumbUrl = prop ? getPrimaryPropertyImage(prop) : null;

              return (
                <div
                  key={b.id}
                  className="p-5 rounded-2xl bg-[#0a2119] border border-emerald-900/70 hover:border-amber-400/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={prop.name}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-emerald-800 cursor-pointer bg-[#061410]"
                        onClick={() => {
                          setMyBookingsModalOpen(false);
                          setSelectedProperty(prop);
                        }}
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-[#061410] flex items-center justify-center shrink-0">
                        <Building className="w-6 h-6 text-slate-500" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <h4
                        onClick={() => {
                          if (prop) {
                            setMyBookingsModalOpen(false);
                            setSelectedProperty(prop);
                          }
                        }}
                        className="text-sm font-bold text-white hover:text-amber-300 cursor-pointer truncate"
                      >
                        {prop ? prop.name : `Property ID: ${b.property_id}`}
                      </h4>

                      <p className="text-xs text-slate-400 mt-1.5 flex items-center gap-2">
                        <span className="flex items-center gap-1 font-semibold text-emerald-300">
                          <Calendar className="w-3.5 h-3.5 text-amber-400" />
                          {formatDate(b.visit_date)}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1 text-slate-300">
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                          {b.time_slot || b.visit_time}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 border-t sm:border-t-0 border-emerald-900/60 pt-3 sm:pt-0">
                    <StatusBadge status={b.status} />
                    <span className="text-[11px] text-slate-400 font-mono">
                      Ref: {b.id.toUpperCase()}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#040f0b] border-t border-emerald-900/60 text-center">
          <p className="text-xs text-slate-400">
            For modifications or assistance, please contact the LUXE ESTATE administration team.
          </p>
        </div>
      </div>
    </div>
  );
};
