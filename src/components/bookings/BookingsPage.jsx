import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { StatusBadge } from '../common/Badge';
import { ConfirmModal } from '../common/ConfirmModal';
import { formatDate, formatCurrency } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import {
  Calendar,
  Clock,
  Search,
  CheckCircle2,
  XCircle,
  UserCheck,
  Trash2,
  Phone,
  Mail,
  Building,
  User,
} from 'lucide-react';

export const BookingsPage = () => {
  const {
    bookings,
    properties,
    updateBookingStatus,
    deleteBooking,
    setSelectedProperty,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [bookingToDelete, setBookingToDelete] = useState(null);

  const statuses = ['All', 'Pending', 'Approved', 'Completed', 'Rejected'];

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter !== 'All' && b.status?.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }

      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const prop = properties.find((p) => p.id === b.property_id);
        const matchCust = b.customer_name?.toLowerCase().includes(term);
        const matchEmail = b.customer_email?.toLowerCase().includes(term);
        const matchProp = prop?.name?.toLowerCase().includes(term);
        const matchId = b.id?.toLowerCase().includes(term);
        if (!matchCust && !matchEmail && !matchProp && !matchId) return false;
      }

      return true;
    });
  }, [bookings, statusFilter, searchTerm, properties]);

  const handleDeleteConfirm = async () => {
    if (bookingToDelete) {
      await deleteBooking(bookingToDelete.id);
      setBookingToDelete(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#060f0c] text-white py-10 sm:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-emerald-900/60">
          <div>
            <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
              Tour Operations &amp; Concierge
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight mt-1">
              Booking Management
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
              Review buyer property walkthrough requests, approve viewing dates, and track tour completion.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-4 py-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-400/30">
              {bookings.filter((b) => b.status === 'Pending').length} Pending Requests
            </span>
          </div>
        </div>

        {/* Filter Tabs & Search */}
        <div className="mt-8 luxury-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#040d0a] rounded-2xl border border-emerald-900/60 w-full md:w-auto">
              {statuses.map((st) => {
                const count =
                  st === 'All'
                    ? bookings.length
                    : bookings.filter((b) => b.status?.toLowerCase() === st.toLowerCase()).length;

                return (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                      statusFilter === st
                        ? 'bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{st}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        statusFilter === st ? 'bg-slate-950 text-white' : 'bg-emerald-950 text-emerald-300'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search booking or buyer..."
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#040d0a] border border-emerald-900/70 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        {/* Bookings List */}
        <div className="mt-8 space-y-4">
          {filteredBookings.length === 0 ? (
            <div className="text-center py-20 luxury-card rounded-3xl p-8">
              <Calendar className="w-12 h-12 text-amber-400/60 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-white">No bookings match this filter</h3>
              <p className="text-xs text-slate-400 mt-1">
                Select another status filter tab or clear your search term.
              </p>
            </div>
          ) : (
            filteredBookings.map((b) => {
              const prop = properties.find((p) => p.id === b.property_id);
              const propThumb = prop ? getPrimaryPropertyImage(prop) : null;

              return (
                <div
                  key={b.id}
                  className="luxury-card rounded-3xl hover:border-amber-400/40 transition-all p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
                >
                  {/* Left: Property & Buyer Info */}
                  <div className="flex flex-col sm:flex-row items-start gap-4 min-w-0 flex-1">
                    {prop ? (
                      <div
                        onClick={() => setSelectedProperty(prop)}
                        className="relative w-full sm:w-36 h-24 rounded-2xl overflow-hidden shrink-0 border border-emerald-900/70 cursor-pointer group bg-[#081a14]"
                      >
                        {propThumb ? (
                          <img
                            src={propThumb}
                            alt={prop.name}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Building className="w-6 h-6 text-slate-500" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/30 group-hover:bg-transparent transition-colors" />
                        <span className="absolute bottom-1.5 left-1.5 text-[10px] font-bold px-2 py-0.5 rounded bg-black/80 text-amber-300 border border-amber-400/30">
                          {formatCurrency(prop.price)}
                        </span>
                      </div>
                    ) : (
                      <div className="w-full sm:w-36 h-24 rounded-2xl bg-[#081a14] flex items-center justify-center shrink-0 border border-emerald-900/60">
                        <Building className="w-6 h-6 text-slate-500" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold text-slate-400">
                          ID: {b.id.toUpperCase()}
                        </span>
                        <StatusBadge status={b.status} />
                      </div>

                      <h3
                        onClick={() => prop && setSelectedProperty(prop)}
                        className="text-base font-bold text-white hover:text-amber-300 cursor-pointer line-clamp-1"
                      >
                        {prop ? prop.name : `Property ID: ${b.property_id}`}
                      </h3>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                        <span className="flex items-center gap-1 font-semibold text-emerald-300">
                          <Calendar className="w-3.5 h-3.5 text-amber-400" />
                          {formatDate(b.visit_date)}
                        </span>
                        <span className="text-slate-600">•</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                          {b.time_slot || b.visit_time}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-400">
                        <span className="font-semibold text-white flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-emerald-400" />
                          {b.customer_name}
                        </span>
                        <span className="flex items-center gap-1">
                          <Mail className="w-3 h-3 text-amber-400" />
                          <a href={`mailto:${b.customer_email}`} className="hover:text-amber-300">
                            {b.customer_email}
                          </a>
                        </span>
                        {b.customer_phone && (
                          <span className="flex items-center gap-1">
                            <Phone className="w-3 h-3 text-amber-400" />
                            <a href={`tel:${b.customer_phone}`} className="hover:text-amber-300">
                              {b.customer_phone}
                            </a>
                          </span>
                        )}
                      </div>

                      {b.notes && (
                        <p className="text-xs text-slate-400 italic mt-1">
                          Request Note: &ldquo;{b.notes}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Status Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 border-t lg:border-t-0 border-emerald-900/60 pt-4 lg:pt-0 shrink-0 justify-end">
                    {b.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => updateBookingStatus(b.id, 'Approved')}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBookingStatus(b.id, 'Rejected')}
                          className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/30 text-rose-300 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}

                    {b.status === 'Approved' && (
                      <button
                        type="button"
                        onClick={() => updateBookingStatus(b.id, 'Completed')}
                        className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Mark Completed</span>
                      </button>
                    )}

                    <select
                      value={b.status}
                      onChange={(e) => updateBookingStatus(b.id, e.target.value)}
                      className="px-3 py-2 rounded-xl border border-emerald-900/80 text-xs font-semibold bg-[#040d0a] text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Approved">Approved</option>
                      <option value="Completed">Completed</option>
                      <option value="Rejected">Rejected</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setBookingToDelete(b)}
                      className="p-2 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 rounded-xl transition-colors cursor-pointer"
                      title="Delete Booking Record"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={Boolean(bookingToDelete)}
        title="Cancel & Delete Booking"
        message={`Are you sure you want to remove the booking record for "${bookingToDelete?.customer_name}"?`}
        confirmText="Yes, Delete Booking"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setBookingToDelete(null)}
      />
    </div>
  );
};
