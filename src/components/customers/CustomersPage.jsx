import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { dataService } from '../../services/dataService';
import { CustomerFormModal } from './CustomerFormModal';
import { ConfirmModal } from '../common/ConfirmModal';
import { StatusBadge } from '../common/Badge';
import { formatDate, formatCurrency } from '../../utils/formatters';
import {
  Search,
  Plus,
  Mail,
  Phone,
  MapPin,
  Edit2,
  Trash2,
  Clock,
  History,
  ExternalLink,
  UserCheck,
  RefreshCw,
} from 'lucide-react';

export const CustomersPage = () => {
  const {
    currentUser,
    customers,
    buyerProfiles: contextBuyerProfiles,
    properties,
    bookings,
    platformStats,
    deleteCustomer,
    setSelectedProperty,
  } = useApp();

  const [buyerProfiles, setBuyerProfiles] = useState(contextBuyerProfiles || []);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [customerToEdit, setCustomerToEdit] = useState(null);
  const [customerToDelete, setCustomerToDelete] = useState(null);

  useEffect(() => {
    if (Array.isArray(contextBuyerProfiles) && contextBuyerProfiles.length > 0) {
      setBuyerProfiles(contextBuyerProfiles);
    }
  }, [contextBuyerProfiles]);

  const loadBuyerProfiles = useCallback(async () => {
    if (currentUser?.role !== 'admin') {
      setBuyerProfiles([]);
      return;
    }
    setProfilesLoading(true);
    try {
      const rows = await dataService.getBuyerProfiles();
      setBuyerProfiles(rows);
    } catch (err) {
      console.warn('Could not load registered buyer profiles:', err?.message);
    } finally {
      setProfilesLoading(false);
    }
  }, [currentUser?.role]);

  useEffect(() => {
    loadBuyerProfiles();
  }, [loadBuyerProfiles]);

  // Combine registered buyer profiles (primary) with any separate CRM-only customer records without duplicating
  const buyerDirectory = useMemo(() => {
    const crmByEmail = new Map();
    const crmByUserId = new Map();

    for (const crm of customers) {
      if (crm.email) {
        crmByEmail.set(crm.email.trim().toLowerCase(), crm);
      }
      if (crm.user_id) {
        crmByUserId.set(String(crm.user_id), crm);
      }
    }

    const matchedCrmIds = new Set();
    const registeredEntries = buyerProfiles.map((profile) => {
      const cleanEmail = (profile.email || '').trim().toLowerCase();
      const crmMatch =
        crmByUserId.get(String(profile.id)) ||
        (cleanEmail ? crmByEmail.get(cleanEmail) : null) ||
        null;

      if (crmMatch?.id) {
        matchedCrmIds.add(String(crmMatch.id));
      }

      return {
        id: profile.id,
        profile_id: profile.id,
        crm_customer_id: crmMatch?.id || null,
        crm_record: crmMatch,
        isRegisteredProfile: true,
        name: profile.name || crmMatch?.name || profile.email?.split('@')[0] || 'Buyer',
        email: profile.email || crmMatch?.email || '',
        phone: profile.phone || crmMatch?.phone || '',
        address: profile.address || crmMatch?.address || '',
        budget_range: profile.budget_range || crmMatch?.budget_range || '',
        registration_date: profile.created_at || crmMatch?.registration_date || null,
        interested_property_id: crmMatch?.interested_property_id || '',
        notes: crmMatch?.notes || '',
      };
    });

    const crmOnlyEntries = customers
      .filter((crm) => !matchedCrmIds.has(String(crm.id)))
      .map((crm) => ({
        ...crm,
        crm_customer_id: crm.id,
        crm_record: crm,
        isRegisteredProfile: false,
      }));

    return [...registeredEntries, ...crmOnlyEntries];
  }, [buyerProfiles, customers]);

  const filteredCustomers = useMemo(() => {
    return buyerDirectory.filter((cust) => {
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      return (
        cust.name?.toLowerCase().includes(term) ||
        cust.email?.toLowerCase().includes(term) ||
        cust.phone?.toLowerCase().includes(term) ||
        cust.address?.toLowerCase().includes(term)
      );
    });
  }, [buyerDirectory, searchTerm]);

  const getCustomerBookings = (custEmail) => {
    if (!custEmail) return [];
    return bookings.filter(
      (b) => b.customer_email?.toLowerCase() === custEmail.toLowerCase()
    );
  };

  const handleDeleteConfirm = async () => {
    if (customerToDelete?.crm_customer_id) {
      await deleteCustomer(customerToDelete.crm_customer_id);
      setCustomerToDelete(null);
    }
  };

  const isAdmin = currentUser?.role === 'admin';
  const totalRegisteredBuyersDisplay = isAdmin
    ? buyerProfiles.length
    : platformStats?.registeredBuyers ?? '—';

  return (
    <div className="min-h-screen bg-[#060f0c] text-white py-10 sm:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-emerald-900/60">
          <div>
            <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
              Buyer Relationship Management
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight mt-1">
              Registered Buyers
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
              Registered buyer profiles, target investment budgets, and private viewing activity.
            </p>
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={loadBuyerProfiles}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl border border-emerald-800 bg-[#081b15] hover:border-amber-400/50 text-slate-200 font-bold text-xs transition-all cursor-pointer"
                title="Refresh registered buyers"
              >
                <RefreshCw className={`w-4 h-4 text-amber-400 ${profilesLoading ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
              <button
                onClick={() => {
                  setCustomerToEdit(null);
                  setFormModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-sm shadow-lg transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add CRM Buyer</span>
              </button>
            </div>
          )}
        </div>

        {/* Stats Row */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div className="p-6 rounded-3xl luxury-card">
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
              Total Registered Buyers
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-black text-white">
                {profilesLoading ? '...' : totalRegisteredBuyersDisplay}
              </span>
              <span className="text-xs font-semibold text-emerald-400">
                Buyer Profiles
              </span>
            </div>
            {isAdmin && customers.length > 0 && (
              <p className="text-[11px] text-slate-400 mt-1">
                {customers.length} separate CRM enquiry {customers.length === 1 ? 'record' : 'records'}
              </p>
            )}
          </div>

          <div className="p-6 rounded-3xl luxury-card">
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
              Active Tour Requests
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-black text-amber-400">
                {bookings.filter((b) => b.status === 'Pending' || b.status === 'Approved').length}
              </span>
              <span className="text-xs font-semibold text-slate-400">In Schedule</span>
            </div>
          </div>

          <div className="p-6 rounded-3xl luxury-card">
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
              Completed Tours
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-black text-white">
                {bookings.filter((b) => b.status === 'Completed').length}
              </span>
              <span className="text-xs font-semibold text-emerald-400">Completed Inspections</span>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="mt-8 luxury-card rounded-3xl p-4 sm:p-5">
          <div className="relative">
            <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search buyers by name, email, phone, or location..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#040d0a] border border-emerald-900/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-all"
            />
          </div>
        </div>

        {/* Buyer Cards */}
        {filteredCustomers.length === 0 ? (
          <div className="mt-8 luxury-card rounded-3xl p-12 text-center">
            <UserCheck className="w-10 h-10 text-amber-400/60 mx-auto mb-3" />
            <h3 className="text-base font-bold text-white">
              {!isAdmin
                ? 'Private Buyer Directory'
                : 'No buyers found'}
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              {!isAdmin
                ? 'Individual buyer contact records are protected by database security policies and visible only to administrators.'
                : profilesLoading
                ? 'Loading registered buyer profiles...'
                : searchTerm
                ? 'No registered buyers match your current search query.'
                : 'Registered buyer profiles will appear here once buyers sign up.'}
            </p>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-8">
            {filteredCustomers.map((cust) => {
              const interestedProp = properties.find((p) => p.id === cust.interested_property_id);
              const customerHistory = getCustomerBookings(cust.email);
              const displayName = cust.name || cust.email?.split('@')[0] || 'Buyer';

              return (
                <div
                  key={cust.id}
                  className="luxury-card rounded-3xl hover:border-amber-400/40 transition-all p-6 sm:p-8 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-400/30 flex items-center justify-center font-bold text-lg">
                          {displayName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-bold text-white">{displayName}</h3>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                cust.isRegisteredProfile
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                                  : 'bg-white/10 text-slate-300 border border-white/15'
                              }`}
                            >
                              {cust.isRegisteredProfile ? 'Registered Buyer' : 'CRM Record'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                            <span>Joined {formatDate(cust.registration_date)}</span>
                            {cust.budget_range && (
                              <>
                                <span>•</span>
                                <span className="text-amber-400 font-semibold">{cust.budget_range}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {cust.crm_record && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setCustomerToEdit(cust.crm_record);
                              setFormModalOpen(true);
                            }}
                            className="p-2 text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-xl transition-colors cursor-pointer"
                            title="Edit CRM Buyer Record"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setCustomerToDelete(cust)}
                            className="p-2 text-slate-400 hover:text-rose-400 hover:bg-rose-950/50 rounded-xl transition-colors cursor-pointer"
                            title="Delete CRM Buyer Record"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Contact Info */}
                    <div className="mt-5 space-y-2 text-xs text-slate-300 bg-[#040d0a] p-4 rounded-2xl border border-emerald-900/60">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <a href={`mailto:${cust.email}`} className="hover:text-amber-300 font-medium truncate">
                          {cust.email}
                        </a>
                      </div>
                      {cust.phone && (
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <a href={`tel:${cust.phone}`} className="hover:text-amber-300 font-medium">
                            {cust.phone}
                          </a>
                        </div>
                      )}
                      {cust.address && (
                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span className="truncate">{cust.address}</span>
                        </div>
                      )}
                    </div>

                    {interestedProp && (
                      <div className="mt-4">
                        <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1.5">
                          Interested Property Target
                        </span>
                        <div
                          onClick={() => setSelectedProperty(interestedProp)}
                          className="flex items-center justify-between p-3 rounded-2xl bg-amber-500/10 border border-amber-400/25 hover:border-amber-400/50 transition-colors cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={interestedProp.image}
                              alt={interestedProp.name}
                              className="w-10 h-10 rounded-xl object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                                {interestedProp.name}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {interestedProp.location} • {formatCurrency(interestedProp.price)}
                              </p>
                            </div>
                          </div>
                          <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-amber-300 shrink-0 ml-2" />
                        </div>
                      </div>
                    )}

                    {cust.notes && (
                      <p className="mt-3 text-xs text-slate-400 italic">Notes: {cust.notes}</p>
                    )}
                  </div>

                  {/* Tour History */}
                  <div className="mt-6 pt-5 border-t border-emerald-900/60">
                    <div className="flex items-center justify-between text-xs mb-3">
                      <span className="font-bold text-slate-300 flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5 text-amber-400" />
                        Tour Booking History ({customerHistory.length})
                      </span>
                    </div>

                    {customerHistory.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">No tour requests logged yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {customerHistory.map((b) => {
                          const prop = properties.find((p) => p.id === b.property_id);
                          return (
                            <div
                              key={b.id}
                              className="p-3 rounded-xl bg-[#040d0a] border border-emerald-900/60 flex items-center justify-between text-xs gap-3"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-white truncate">
                                  {prop ? prop.name : `Property ID: ${b.property_id}`}
                                </p>
                                <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                                  <Clock className="w-3 h-3 text-amber-400" />
                                  {formatDate(b.visit_date)} • {b.time_slot || b.visit_time}
                                </p>
                              </div>
                              <StatusBadge status={b.status} className="shrink-0" />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <CustomerFormModal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        initialData={customerToEdit}
      />

      <ConfirmModal
        isOpen={Boolean(customerToDelete)}
        title="Remove Buyer CRM Record"
        message={`Are you sure you want to remove CRM buyer record "${customerToDelete?.name}"?`}
        confirmText="Yes, Remove Record"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setCustomerToDelete(null)}
      />
    </div>
  );
};
