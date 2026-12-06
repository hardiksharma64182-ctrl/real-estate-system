import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { getSupabaseClient } from '../../services/supabaseClient';
import { dataService } from '../../services/dataService';
import { AdminSidebar } from './AdminSidebar';
import { AdminPurchaseManagement } from './AdminPurchaseManagement';
import { PropertiesPage } from '../properties/PropertiesPage';
import { PropertyFormModal } from '../properties/PropertyFormModal';
import { OwnersPage } from '../owners/OwnersPage';
import { CustomersPage } from '../customers/CustomersPage';
import { BookingsPage } from '../bookings/BookingsPage';
import { StatusBadge, TypeBadge } from '../common/Badge';
import { THEMES } from '../common/ThemeSelector';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { getPrimaryPropertyImage } from '../../utils/propertyImages';
import {
  Building,
  Users,
  UserCheck,
  Calendar,
  Clock,
  TrendingUp,
  ExternalLink,
  Plus,
  RefreshCw,
  Database,
  BarChart3,
  PieChart,
  CreditCard,
  Download,
  Search,
  Palette,
  Check,
  AlertTriangle,
  DollarSign,
  Settings,
} from 'lucide-react';

export const AdminDashboard = () => {
  const {
    currentUser,
    adminSection,
    setAdminSection,
    properties,
    owners,
    buyerProfiles,
    bookings,
    updateBookingStatus,
    setSelectedProperty,
    refreshData,
    setSupabaseModalOpen,
    currentTheme,
    changeTheme,
    addToast,
  } = useApp();

  // Payments & Reports state
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('All');

  // Users & Settings state
  const [profiles, setProfiles] = useState([]);
  const [settingsOwners, setSettingsOwners] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [addPropertyModalOpen, setAddPropertyModalOpen] = useState(false);
  const [profilesError, setProfilesError] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [linkingProfileId, setLinkingProfileId] = useState(null);

  const loadPayments = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setPaymentsLoading(true);
    try {
      const { data, error } = await supabase
        .from('payments')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setPayments(data || []);
    } catch (err) {
      console.warn('Could not load payments:', err.message);
    } finally {
      setPaymentsLoading(false);
    }
  }, []);

  const loadProfiles = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setProfilesLoading(true);
    setProfilesError('');
    try {
      const [profilesRes, ownersRes] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('owners').select('id, name, email, phone, created_at').order('created_at', { ascending: false }),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      setProfiles(profilesRes.data || []);
      if (!ownersRes.error && Array.isArray(ownersRes.data)) {
        setSettingsOwners(ownersRes.data);
      }
    } catch (err) {
      console.warn('Could not load profiles:', err.message);
      setProfilesError(err.message || 'Could not load user profiles.');
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (adminSection === 'payments') loadPayments();
    if (adminSection === 'overview' || adminSection === 'settings') loadProfiles();
  }, [adminSection, loadPayments, loadProfiles]);

  const handleLinkOwnerProfile = async (profileId, ownerId) => {
    if (currentUser?.role !== 'admin' || linkingProfileId) return;
    setLinkingProfileId(profileId);
    try {
      const updatedProfile = await dataService.linkProfileToOwner(profileId, ownerId || null);
      setProfiles((prev) =>
        prev.map((p) => (p.id === profileId ? { ...p, ...updatedProfile } : p))
      );
      await refreshData();
      addToast({
        type: 'success',
        title: 'Owner Link Updated',
        message: ownerId
          ? 'Profile linked to owner record and role set to owner.'
          : 'Owner link removed and role set to customer.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err.message || 'Could not update profile owner link.',
      });
    } finally {
      setLinkingProfileId(null);
    }
  };

  const handleCreateAndLinkOwner = async (profile) => {
    const hasOwnerId = Boolean(profile?.owner_id && String(profile.owner_id).trim());
    if (currentUser?.role !== 'admin' || linkingProfileId) return;
    if (profile?.role !== 'owner' || hasOwnerId) return;
    setLinkingProfileId(profile.id);
    try {
      const { owner, profile: updatedProfile, createdNewOwner } =
        await dataService.createAndLinkOwnerForProfile(profile);
      setProfiles((prev) =>
        prev.map((p) => (p.id === profile.id ? { ...p, ...updatedProfile } : p))
      );
      setSettingsOwners((prev) => {
        if (!owner?.id || prev.some((o) => String(o.id) === String(owner.id))) return prev;
        return [owner, ...prev];
      });
      await refreshData();
      addToast({
        type: 'success',
        title: 'Owner Account Linked',
        message: createdNewOwner
          ? `Created owner record (${owner.id}) for ${profile.email} and linked profiles.owner_id.`
          : `Linked existing owner record (${owner.id}) to ${profile.email}.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Owner Linking Failed',
        message: err.message || 'Could not create and link owner record.',
      });
    } finally {
      setLinkingProfileId(null);
    }
  };

  const exportCsvReport = (filename, headers, rows) => {
    const csv = [
      headers.join(','),
      ...rows.map((r) =>
        r.map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Sub-views
  if (adminSection === 'properties') {
    return (
      <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c]">
        <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />
        <div className="flex-1 overflow-x-hidden">
          <PropertiesPage />
        </div>
      </div>
    );
  }

  if (adminSection === 'owners') {
    return (
      <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c]">
        <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />
        <div className="flex-1 overflow-x-hidden">
          <OwnersPage />
        </div>
      </div>
    );
  }

  if (adminSection === 'customers') {
    return (
      <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c]">
        <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />
        <div className="flex-1 overflow-x-hidden">
          <CustomersPage />
        </div>
      </div>
    );
  }

  if (adminSection === 'bookings') {
    return (
      <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c]">
        <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />
        <div className="flex-1 overflow-x-hidden">
          <BookingsPage />
        </div>
      </div>
    );
  }

  if (adminSection === 'purchases') {
    return (
      <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c]">
        <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />
        <div className="flex-1 overflow-x-hidden">
          <AdminPurchaseManagement />
        </div>
      </div>
    );
  }

  // ===================== PAYMENTS & REPORTS =====================
  if (adminSection === 'payments') {
    const verifiedPayments = payments.filter(
      (p) => ['Verified', 'Completed'].includes(p.status) && !p.is_demo
    );
    const demoPayments = payments.filter((p) => p.is_demo || p.status === 'Demo_Completed');
    const pendingOrFailed = payments.filter((p) =>
      ['Pending', 'Authorized', 'Failed', 'Expired', 'Refund_Required'].includes(p.status)
    );

    const verifiedRevenue = verifiedPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const demoVolume = demoPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const filteredPayments = payments.filter((p) => {
      const matchesStatus = paymentStatusFilter === 'All' || p.status === paymentStatusFilter;
      const q = paymentSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.customer_name?.toLowerCase().includes(q) ||
        p.customer_email?.toLowerCase().includes(q) ||
        p.property_name?.toLowerCase().includes(q) ||
        p.transaction_id?.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });

    const handleExportPayments = () => {
      exportCsvReport(
        `luxe-estate-payments-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Transaction ID', 'Property', 'Buyer', 'Email', 'Amount', 'Method', 'Status', 'Is Demo', 'Date'],
        filteredPayments.map((p) => [
          p.transaction_id || p.id,
          p.property_name || p.property_id || '-',
          p.customer_name,
          p.customer_email,
          p.amount,
          p.payment_method,
          p.status,
          p.is_demo ? 'Yes' : 'No',
          p.created_at,
        ])
      );
      addToast({ type: 'success', title: 'Report Exported', message: 'Payments CSV downloaded.' });
    };

    const handleExportPortfolio = () => {
      exportCsvReport(
        `luxe-estate-portfolio-${new Date().toISOString().slice(0, 10)}.csv`,
        ['ID', 'Name', 'Type', 'Location', 'Price', 'Availability', 'Bedrooms', 'Bathrooms', 'Area SqFt'],
        properties.map((p) => [
          p.id,
          p.name,
          p.type,
          p.location,
          p.price,
          p.availability,
          p.bedrooms,
          p.bathrooms,
          p.area_sqft,
        ])
      );
      addToast({ type: 'success', title: 'Report Exported', message: 'Portfolio CSV downloaded.' });
    };

    return (
      <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c] text-white">
        <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />
        <div className="flex-1 p-6 sm:p-10 max-w-7xl mx-auto w-full space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-emerald-900/60">
            <div>
              <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
                Financial Ledger &amp; Reports
              </span>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight mt-1">
                Payments &amp; Revenue Reports
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Audit verified production transactions separately from demo records and export executive reports.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={loadPayments}
                className="p-2.5 rounded-xl border border-emerald-800 bg-[#081b15] hover:border-amber-400/50 text-slate-200 cursor-pointer"
                title="Refresh payments"
              >
                <RefreshCw className={`w-4 h-4 text-amber-400 ${paymentsLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={handleExportPortfolio}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-800 bg-[#081b15] hover:border-amber-400/50 text-slate-100 text-xs font-bold cursor-pointer"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>Export Portfolio CSV</span>
              </button>
              <button
                onClick={handleExportPayments}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export Payments CSV</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-3xl luxury-card">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mb-3">
                <DollarSign className="w-5 h-5" />
              </div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                Verified Revenue
              </span>
              <div className="text-2xl font-black text-emerald-400 mt-1">
                {formatCurrency(verifiedRevenue)}
              </div>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                {verifiedPayments.length} verified transactions
              </span>
            </div>

            <div className="p-5 rounded-3xl luxury-card">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center mb-3">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                Demo / Test Volume
              </span>
              <div className="text-2xl font-black text-white mt-1">
                {formatCurrency(demoVolume)}
              </div>
              <span className="text-[11px] text-amber-300 font-semibold mt-0.5 block">
                {demoPayments.length} non-production records
              </span>
            </div>

            <div className="p-5 rounded-3xl luxury-card">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center mb-3">
                <Clock className="w-5 h-5" />
              </div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                Pending / Failed
              </span>
              <div className="text-2xl font-black text-white mt-1">{pendingOrFailed.length}</div>
              <span className="text-[11px] text-slate-400 mt-0.5 block">Requires review</span>
            </div>

            <div className="p-5 rounded-3xl luxury-card">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center mb-3">
                <CreditCard className="w-5 h-5" />
              </div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                Total Records
              </span>
              <div className="text-2xl font-black text-white mt-1">{payments.length}</div>
              <span className="text-[11px] text-slate-400 mt-0.5 block">All ledger entries</span>
            </div>
          </div>

          <div className="p-6 rounded-3xl luxury-card space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Search by buyer, property, or transaction ID..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['All', 'Verified', 'Completed', 'Pending', 'Authorized', 'Failed', 'Expired', 'Refund_Required', 'Refund_Pending', 'Refunded', 'Demo_Completed'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setPaymentStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                      paymentStatusFilter === st
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#040d0a] border border-emerald-900/60 text-slate-300 hover:text-white'
                    }`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#040d0a] text-amber-400 uppercase text-[10px] font-bold border-b border-emerald-900/60">
                  <tr>
                    <th className="px-4 py-3">Transaction</th>
                    <th className="px-4 py-3">Property</th>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Environment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-950/70">
                  {filteredPayments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                        <CreditCard className="w-9 h-9 text-amber-400/50 mx-auto mb-2" />
                        <p className="font-bold text-white">No payment records found</p>
                        <p className="text-[11px] mt-1">
                          Verified and demo transactions will appear here once recorded.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-emerald-950/35">
                        <td className="px-4 py-3.5 font-mono font-semibold text-white">
                          {p.transaction_id || p.id}
                          <div className="text-[10px] font-sans text-slate-400">{p.payment_method}</div>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-200">
                          {p.property_name || p.property_id || 'General'}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          <div className="font-semibold text-white">{p.customer_name}</div>
                          <div className="text-[11px] text-slate-400">{p.customer_email}</div>
                        </td>
                        <td className="px-4 py-3.5 font-extrabold text-amber-300">
                          {formatCurrency(p.amount, p.currency || 'INR')}
                        </td>
                        <td className="px-4 py-3.5">
                          {p.is_demo || p.status === 'Demo_Completed' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-400/30">
                              Demo
                            </span>
                          ) : p.payment_environment === 'test' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-400/30">
                              Razorpay Test
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                              Production
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={p.status === 'Demo_Completed' ? 'Pending' : p.status} />
                        </td>
                        <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                          {formatDate(p.created_at)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===================== USERS & WEBSITE SETTINGS =====================
  if (adminSection === 'settings') {
    const dbStatus = dataService.getDbStatus();
    const resolvedOwnersList = settingsOwners.length > 0 ? settingsOwners : owners;
    const ownersById = new Map(resolvedOwnersList.map((o) => [String(o.id), o]));

    const getRoleDisplayLabel = (role) => {
      if (role === 'admin') return 'Admin';
      if (role === 'owner') return 'Owner';
      if (role === 'customer') return 'Buyer';
      return role || 'Unknown';
    };

    const unlinkedOwnerProfilesCount = profiles.filter((p) => {
      if (p.role !== 'owner') return false;
      const oid = p.owner_id ? String(p.owner_id).trim() : '';
      return !oid || !ownersById.has(oid);
    }).length;

    const filteredProfiles = profiles.filter((p) => {
      const q = userSearch.trim().toLowerCase();
      if (!q) return true;
      const roleLabel = getRoleDisplayLabel(p.role).toLowerCase();
      const linkedOwner = p.owner_id ? ownersById.get(String(p.owner_id)) : null;
      return (
        p.name?.toLowerCase().includes(q) ||
        p.email?.toLowerCase().includes(q) ||
        p.role?.toLowerCase().includes(q) ||
        roleLabel.includes(q) ||
        linkedOwner?.name?.toLowerCase().includes(q) ||
        linkedOwner?.id?.toLowerCase().includes(q)
      );
    });

    return (
      <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c] text-white">
        <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />
        <div className="flex-1 p-6 sm:p-10 max-w-7xl mx-auto w-full space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-emerald-900/60">
            <div>
              <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
                System Administration
              </span>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight mt-1">
                Users &amp; Website Settings
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Manage owner account linking, customize website appearance, and inspect cloud connectivity.
              </p>
            </div>
            <button
              onClick={loadProfiles}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-800 bg-[#081b15] hover:border-amber-400/50 text-slate-200 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-amber-400 ${profilesLoading ? 'animate-spin' : ''}`} />
              <span>Sync Users</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 p-6 rounded-3xl luxury-card">
              <div className="flex items-center gap-2 text-xs uppercase font-bold tracking-wider text-amber-400 mb-1">
                <Palette className="w-4 h-4" />
                <span>Website Theme &amp; Branding</span>
              </div>
              <h3 className="text-lg font-bold text-white mb-4">Active Color Palette</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {THEMES.map((t) => {
                  const isCurrent = t.id === currentTheme;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        changeTheme(t.id);
                        addToast({
                          type: 'success',
                          title: 'Theme Updated',
                          message: `Website palette set to ${t.name}.`,
                        });
                      }}
                      className={`p-3.5 rounded-2xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                        isCurrent
                          ? 'border-amber-400 bg-amber-500/15 shadow-xs'
                          : 'border-emerald-900/70 hover:border-emerald-700 bg-[#040d0a]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center -space-x-1.5">
                          <span
                            className="w-5 h-5 rounded-full border-2 border-white/80 shadow-xs"
                            style={{ backgroundColor: t.primaryColor }}
                          />
                          <span
                            className="w-5 h-5 rounded-full border-2 border-white/80 shadow-xs"
                            style={{ backgroundColor: t.accentColor }}
                          />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white">{t.name}</p>
                          <p className="text-[10px] text-slate-400">{t.subtitle}</p>
                        </div>
                      </div>
                      {isCurrent && (
                        <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-6 rounded-3xl luxury-card flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs uppercase font-bold tracking-wider text-amber-400 mb-2">
                  <Database className="w-4 h-4" />
                  <span>Cloud Engine</span>
                </div>
                <h3 className="text-lg font-bold text-white">Supabase Connection</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Status:{' '}
                  <span className={dbStatus.connected ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {dbStatus.connected ? 'Connected' : 'Not Configured'}
                  </span>
                </p>
                <p className="text-[11px] font-mono text-slate-400 mt-3 break-all bg-[#040d0a] p-3 rounded-xl border border-emerald-900/70">
                  {dbStatus.url}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSupabaseModalOpen(true)}
                className="mt-5 w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 hover:brightness-105 text-slate-950 font-extrabold text-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <Settings className="w-4 h-4" />
                <span>Configure Database Keys</span>
              </button>
            </div>
          </div>

          {/* Registered Profiles & Owner Linking */}
          <div className="p-6 rounded-3xl luxury-card space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">Registered Platform Users</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  View authenticated user roles (Admin, Owner, Buyer) and link owner profiles cleanly.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter users by name, email, role..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#040d0a] border border-emerald-900/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {profilesError && (
              <div className="p-3.5 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs">
                {profilesError}
              </div>
            )}

            {unlinkedOwnerProfilesCount > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-amber-200 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong>{unlinkedOwnerProfilesCount}</strong>{' '}
                  {unlinkedOwnerProfilesCount === 1
                    ? 'owner profile is missing an owner record link (`owner_id` is NULL).'
                    : 'owner profiles are missing an owner record link (`owner_id` is NULL).'}{' '}
                  Click <strong>Create &amp; Link Owner</strong> on the row below to create an owner record from the profile and link{' '}
                  <code className="font-mono">profiles.owner_id</code>.
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#040d0a] text-amber-400 uppercase text-[10px] font-bold border-b border-emerald-900/60">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Linked Owner Account</th>
                    <th className="px-4 py-3">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-950/70">
                  {filteredProfiles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        No user profiles found.
                      </td>
                    </tr>
                  ) : (
                    filteredProfiles.map((u) => {
                      const isRowLinking = linkingProfileId === u.id;
                      const trimmedOwnerId = u.owner_id ? String(u.owner_id).trim() : '';
                      const isOwnerRole = u.role === 'owner';
                      const linkedOwner = trimmedOwnerId
                        ? ownersById.get(trimmedOwnerId) || null
                        : null;
                      const isMissingOwnerId = isOwnerRole && !trimmedOwnerId;
                      const isInvalidOwnerLink =
                        isOwnerRole && Boolean(trimmedOwnerId) && !linkedOwner;
                      const showNotLinked = isMissingOwnerId || isInvalidOwnerLink;

                      return (
                        <tr key={u.id} className="hover:bg-emerald-950/35">
                          <td className="px-4 py-3.5 font-bold text-white">{u.name}</td>
                          <td className="px-4 py-3.5 font-mono text-slate-300">{u.email}</td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  u.role === 'admin'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                                    : u.role === 'owner'
                                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                                }`}
                              >
                                {getRoleDisplayLabel(u.role)}
                              </span>
                              {showNotLinked && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-400/30">
                                  Not Linked
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            {u.role === 'admin' ? (
                              <span className="text-[11px] text-slate-400">Administrator</span>
                            ) : u.role === 'customer' ? (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#040d0a] border border-emerald-900/60 text-slate-300 text-[11px] font-medium">
                                Not an Owner (Buyer)
                              </span>
                            ) : isOwnerRole && linkedOwner ? (
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="font-semibold text-emerald-300">
                                    {linkedOwner.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400">
                                    {linkedOwner.id}
                                  </div>
                                </div>
                                {resolvedOwnersList.length > 1 && (
                                  <select
                                    value={linkedOwner.id}
                                    disabled={Boolean(linkingProfileId)}
                                    onChange={(e) => handleLinkOwnerProfile(u.id, e.target.value)}
                                    className="px-2 py-1 rounded-lg border border-emerald-900/80 bg-[#040d0a] text-[11px] text-slate-200 disabled:opacity-60"
                                    aria-label={`Change linked owner for ${u.email}`}
                                  >
                                    {resolvedOwnersList.map((o) => (
                                      <option key={o.id} value={o.id}>
                                        {o.name} ({o.id})
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            ) : isOwnerRole ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-semibold">
                                  Not Linked
                                  {isInvalidOwnerLink && (
                                    <span className="ml-1 font-mono text-[10px] text-amber-200">
                                      ({trimmedOwnerId})
                                    </span>
                                  )}
                                </span>
                                {resolvedOwnersList.length > 0 && (
                                  <select
                                    value=""
                                    disabled={Boolean(linkingProfileId)}
                                    onChange={(e) => handleLinkOwnerProfile(u.id, e.target.value)}
                                    className="px-2.5 py-1.5 rounded-lg border border-emerald-900/80 bg-[#040d0a] text-xs text-slate-200 disabled:opacity-60"
                                  >
                                    <option value="">Select existing owner...</option>
                                    {resolvedOwnersList.map((o) => (
                                      <option key={o.id} value={o.id}>
                                        {o.name} ({o.id})
                                      </option>
                                    ))}
                                  </select>
                                )}
                                {isMissingOwnerId && (
                                  <button
                                    type="button"
                                    disabled={Boolean(linkingProfileId)}
                                    onClick={() => handleCreateAndLinkOwner(u)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                                    title="Create a public.owners record from this profile and link profiles.owner_id"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>
                                      {isRowLinking ? 'Linking...' : 'Create & Link Owner'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {getRoleDisplayLabel(u.role)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-400 whitespace-nowrap">
                            {formatDate(u.created_at)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===================== OVERVIEW DASHBOARD =====================
  const effectiveBuyerProfiles =
    profiles.length > 0
      ? profiles.filter((p) => p.role === 'customer')
      : buyerProfiles;

  const totalProperties = properties.length;
  const availableProperties = properties.filter((p) => p.availability === 'Available').length;
  const totalOwners = owners.length;
  const totalBuyers = effectiveBuyerProfiles.length;
  const totalBookings = bookings.length;
  const pendingBookings = bookings.filter((b) => b.status === 'Pending').length;
  const approvedBookings = bookings.filter((b) => b.status === 'Approved').length;
  const completedBookings = bookings.filter((b) => b.status === 'Completed').length;
  const rejectedBookings = bookings.filter((b) => b.status === 'Rejected').length;

  const totalPortfolioValue = properties.reduce((sum, p) => sum + (Number(p.price) || 0), 0);

  const typeCounts = {
    Villa: properties.filter((p) => p.type === 'Villa').length,
    Apartment: properties.filter((p) => p.type === 'Apartment').length,
    House: properties.filter((p) => p.type === 'House').length,
    Commercial: properties.filter((p) => p.type === 'Commercial').length,
  };

  const recentBookings = [...bookings].slice(0, 5);
  const recentListings = [...properties].slice(0, 4);
  const recentBuyers = [...effectiveBuyerProfiles].slice(0, 5);
  const recentOwners = [...owners].slice(0, 5);

  const monthlyStats = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));

    const year = date.getFullYear();
    const monthIndex = date.getMonth();

    const tours = bookings.filter((booking) => {
      if (!booking.visit_date) return false;
      const [visitYear, visitMonth] = booking.visit_date.split('-').map(Number);
      return visitYear === year && visitMonth - 1 === monthIndex;
    }).length;

    return {
      month: date.toLocaleString('en-IN', { month: 'short' }),
      tours,
    };
  });

  const maxMonthlyTours = Math.max(4, ...monthlyStats.map((m) => m.tours));

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#060f0c] text-white">
      <AdminSidebar activeSection={adminSection} onSelectSection={setAdminSection} />

      <div className="flex-1 p-6 sm:p-10 max-w-7xl mx-auto w-full space-y-8">
        {/* Top Control Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-emerald-900/60">
          <div>
            <span className="text-xs uppercase font-bold tracking-[0.2em] text-amber-400">
              Executive Command Console
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight mt-1">
              Admin Analytics &amp; Operations
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Real-time synchronization across properties, verified owners, registered buyers, and tour bookings.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                refreshData();
                loadProfiles();
              }}
              className="p-2.5 rounded-xl border border-emerald-800 bg-[#081b15] hover:border-amber-400/50 text-slate-200 transition-colors cursor-pointer"
              title="Refresh database"
            >
              <RefreshCw className={`w-4 h-4 text-amber-400 ${profilesLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => setAddPropertyModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 text-xs font-extrabold shadow-lg transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Property</span>
            </button>
            <button
              onClick={() => setAdminSection('properties')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-800 bg-[#081b15] hover:border-amber-400/50 text-slate-200 text-xs font-bold transition-all cursor-pointer"
            >
              <Building className="w-4 h-4 text-amber-400" />
              <span>Manage Properties</span>
            </button>
          </div>
        </div>

        {/* KPI Cards (5 Core Metrics) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div
            onClick={() => setAdminSection('properties')}
            className="p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
              <Building className="w-5 h-5" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
              Total Properties
            </span>
            <div className="text-2xl font-black text-white mt-1">{totalProperties}</div>
            <span className="text-[11px] text-amber-300 font-semibold mt-0.5 block">
              {availableProperties} Available
            </span>
          </div>

          <div
            onClick={() => setAdminSection('owners')}
            className="p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
              <Users className="w-5 h-5" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
              Registered Owners
            </span>
            <div className="text-2xl font-black text-white mt-1">{totalOwners}</div>
            <span className="text-[11px] text-emerald-300 mt-0.5 block">Verified Title Holders</span>
          </div>

          <div
            onClick={() => setAdminSection('customers')}
            className="p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
              <UserCheck className="w-5 h-5" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
              Registered Buyers
            </span>
            <div className="text-2xl font-black text-white mt-1">
              {profilesLoading && totalBuyers === 0 ? '...' : totalBuyers}
            </div>
            <span className="text-[11px] text-emerald-300 font-semibold mt-0.5 block">
              Active Buyer Accounts
            </span>
          </div>

          <div
            onClick={() => setAdminSection('bookings')}
            className="p-5 rounded-3xl luxury-card hover:border-amber-400/50 transition-all cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-400 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
              <Calendar className="w-5 h-5" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
              Total Bookings
            </span>
            <div className="text-2xl font-black text-white mt-1">{totalBookings}</div>
            <span className="text-[11px] text-amber-300 font-semibold mt-0.5 block">
              {pendingBookings} Pending
            </span>
          </div>

          <div className="p-5 rounded-3xl bg-gradient-to-br from-[#0c2c23] to-[#061510] border border-amber-400/35 shadow-xl">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center mb-3">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider text-amber-200/80 block">
              Portfolio Value
            </span>
            <div className="text-xl font-black text-amber-300 mt-1">
              {formatCurrency(totalPortfolioValue)}
            </div>
            <span className="text-[11px] text-slate-300 mt-0.5 block">Total Listed Valuation</span>
          </div>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
          {/* Monthly Booking Tour Trends */}
          <div className="lg:col-span-2 p-6 sm:p-7 rounded-3xl luxury-card">
            <div className="flex items-center justify-between mb-6">
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-amber-400 flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4" />
                  Live Tour Velocity
                </span>
                <h3 className="text-lg font-bold text-white mt-0.5">
                  Monthly Booking Tour Trends
                </h3>
              </div>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <span className="w-3 h-3 rounded-md bg-amber-400" />
                Scheduled Tours
              </span>
            </div>

            <div className="h-60 flex items-end justify-between gap-4 pt-6 px-2 border-b border-emerald-900/60">
              {monthlyStats.map((item) => {
                const barHeight = Math.max(6, Math.min(100, (item.tours / maxMonthlyTours) * 100));
                return (
                  <div key={item.month} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                    <div className="relative w-full flex items-end justify-center h-full">
                      <div
                        style={{ height: `${item.tours === 0 ? 4 : barHeight}%` }}
                        className={`w-full max-w-[34px] rounded-t-xl transition-all duration-300 relative ${
                          item.tours > 0
                            ? 'bg-gradient-to-t from-emerald-600 via-emerald-400 to-amber-400 group-hover:brightness-110'
                            : 'bg-emerald-950/70'
                        }`}
                      >
                        <span className="opacity-0 group-hover:opacity-100 absolute -top-7 left-1/2 -translate-x-1/2 bg-black border border-amber-400/40 text-amber-300 text-[10px] font-bold py-0.5 px-2 rounded pointer-events-none transition-opacity whitespace-nowrap">
                          {item.tours}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-300 mt-1">{item.month}</span>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
              <span>Last 6 calendar months</span>
              <span>Derived from live Supabase bookings</span>
            </div>
          </div>

          {/* Asset Composition & Booking Queue */}
          <div className="p-6 sm:p-7 rounded-3xl luxury-card flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs uppercase font-bold tracking-wider text-amber-400 mb-1">
                <PieChart className="w-4 h-4" />
                <span>Asset Composition</span>
              </div>
              <h3 className="text-lg font-bold text-white">Property Categories</h3>

              <div className="mt-5 space-y-4">
                {Object.entries(typeCounts).map(([catName, count]) => {
                  const percentage = totalProperties > 0 ? Math.round((count / totalProperties) * 100) : 0;
                  return (
                    <div key={catName}>
                      <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                        <span className="text-slate-200">{catName}</span>
                        <span className="text-amber-300">
                          {count} ({percentage}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#040d0a] overflow-hidden border border-emerald-950">
                        <div
                          style={{ width: `${percentage}%` }}
                          className={`h-full rounded-full ${
                            catName === 'Villa'
                              ? 'bg-amber-400'
                              : catName === 'Apartment'
                              ? 'bg-emerald-400'
                              : catName === 'House'
                              ? 'bg-sky-400'
                              : 'bg-purple-400'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-7 pt-5 border-t border-emerald-900/60">
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-2.5">
                Booking Queue Status
              </span>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25">
                  <span className="text-[10px] text-amber-300 uppercase font-bold block">Pending</span>
                  <span className="text-base font-extrabold text-white">{pendingBookings}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25">
                  <span className="text-[10px] text-emerald-300 uppercase font-bold block">Approved</span>
                  <span className="text-base font-extrabold text-white">{approvedBookings}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/25">
                  <span className="text-[10px] text-sky-300 uppercase font-bold block">Completed</span>
                  <span className="text-base font-extrabold text-white">{completedBookings}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-400/25">
                  <span className="text-[10px] text-rose-300 uppercase font-bold block">Rejected</span>
                  <span className="text-base font-extrabold text-white">{rejectedBookings}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Recent Buyer & Owner Registrations Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
          {/* Recent Buyer Registrations */}
          <div className="p-6 sm:p-7 rounded-3xl luxury-card">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-lg font-bold text-white">Recent Buyer Registrations</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Verified buyer profiles from Supabase (`role = customer`).
                </p>
              </div>
              <button
                onClick={() => setAdminSection('customers')}
                className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
              >
                <span>View All ({totalBuyers})</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentBuyers.length === 0 ? (
              <div className="py-10 text-center rounded-2xl border border-dashed border-emerald-900/70 bg-[#040d0a]">
                <UserCheck className="w-8 h-8 text-emerald-400/60 mx-auto mb-2" />
                <p className="text-sm font-bold text-white">No registered buyers yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  New buyer registrations appear here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentBuyers.map((buyer) => (
                  <div
                    key={buyer.id}
                    className="p-3.5 rounded-2xl bg-[#040d0a] border border-emerald-900/60 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center font-bold text-sm shrink-0">
                        {(buyer.name || buyer.email || 'B').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {buyer.name || buyer.email?.split('@')[0] || 'Buyer'}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate font-mono">{buyer.email}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                        Buyer
                      </span>
                      <p className="text-[10px] text-slate-400 mt-1">{formatDate(buyer.created_at)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Owner Registrations */}
          <div className="p-6 sm:p-7 rounded-3xl luxury-card">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-lg font-bold text-white">Recent Owner Registrations</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Verified property owners registered in Supabase.
                </p>
              </div>
              <button
                onClick={() => setAdminSection('owners')}
                className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
              >
                <span>View All ({totalOwners})</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentOwners.length === 0 ? (
              <div className="py-10 text-center rounded-2xl border border-dashed border-emerald-900/70 bg-[#040d0a]">
                <Users className="w-8 h-8 text-amber-400/60 mx-auto mb-2" />
                <p className="text-sm font-bold text-white">No registered owners yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  Owner accounts created or linked by Admin appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentOwners.map((owner) => (
                  <div
                    key={owner.id}
                    className="p-3.5 rounded-2xl bg-[#040d0a] border border-emerald-900/60 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center font-bold text-sm shrink-0">
                        {(owner.name || 'O').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{owner.name}</p>
                        <p className="text-[11px] text-slate-400 truncate font-mono">{owner.email}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-400/30">
                        Owner
                      </span>
                      <p className="text-[10px] text-slate-400 mt-1">{formatDate(owner.created_at)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Booking Activity */}
        <div className="p-6 sm:p-7 rounded-3xl luxury-card">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-lg font-bold text-white">Recent Booking Activity</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Review incoming buyer walkthrough requests and approve or reject instantly.
              </p>
            </div>
            <button
              onClick={() => setAdminSection('bookings')}
              className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
            >
              <span>View All Bookings ({bookings.length})</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#040d0a] text-amber-400 uppercase text-[10px] font-bold border-b border-emerald-900/60">
                <tr>
                  <th className="px-4 py-3">Property</th>
                  <th className="px-4 py-3">Buyer</th>
                  <th className="px-4 py-3">Date &amp; Slot</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Instant Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-950/70">
                {recentBookings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center">
                      <Calendar className="w-9 h-9 text-amber-400/50 mx-auto mb-3" />
                      <p className="text-sm font-bold text-white">No Bookings Available Yet</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Buyer bookings will appear here once submitted.
                      </p>
                    </td>
                  </tr>
                ) : (
                  recentBookings.map((b) => {
                    const prop = properties.find((p) => p.id === b.property_id);
                    return (
                      <tr key={b.id} className="hover:bg-emerald-950/35">
                        <td className="px-4 py-3.5 font-bold text-white max-w-xs truncate">
                          {prop ? prop.name : `Property #${b.property_id}`}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          <div className="font-semibold text-white">{b.customer_name}</div>
                          <div className="text-[11px] text-slate-400">{b.customer_email}</div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-300 whitespace-nowrap">
                          <div className="font-semibold text-emerald-300">{formatDate(b.visit_date)}</div>
                          <div className="text-[11px] text-slate-400">{b.time_slot || b.visit_time}</div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusBadge status={b.status} />
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {b.status === 'Pending' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => updateBookingStatus(b.id, 'Approved')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => updateBookingStatus(b.id, 'Rejected')}
                                className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/30 text-rose-300 font-bold text-[11px] cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-mono">
                              Ref: {b.id.toUpperCase()}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Property Listings */}
        <div className="p-6 sm:p-7 rounded-3xl luxury-card">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-lg font-bold text-white">Recent Property Listings</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Newest residential and commercial estates in the database.
              </p>
            </div>
            <button
              onClick={() => setAdminSection('properties')}
              className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Manage All Properties</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {recentListings.length === 0 ? (
              <div className="col-span-full py-10 text-center rounded-2xl border border-dashed border-emerald-900/70 bg-[#040d0a]">
                <Building className="w-10 h-10 text-amber-400/50 mx-auto mb-3" />
                <h4 className="text-sm font-bold text-white">No Properties Available</h4>
                <p className="text-xs text-slate-400 mt-1">
                  Property listings will appear here once added to the database.
                </p>
              </div>
            ) : (
              recentListings.map((prop) => {
                const thumbUrl = getPrimaryPropertyImage(prop);
                return (
                <div
                  key={prop.id}
                  onClick={() => setSelectedProperty(prop)}
                  className="group p-3 rounded-2xl border border-emerald-900/60 hover:border-amber-400/50 bg-[#040d0a] transition-all cursor-pointer"
                >
                  <div className="aspect-[16/10] rounded-xl overflow-hidden mb-3 relative bg-[#081b15]">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={prop.name}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-500">
                        <Building className="w-10 h-10" />
                      </div>
                    )}
                    <div className="absolute top-2 left-2">
                      <TypeBadge type={prop.type} className="bg-black/75 text-white border-white/20 text-[10px]" />
                    </div>
                  </div>
                  <h4 className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                    {prop.name}
                  </h4>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">{prop.location}</p>
                  <div className="mt-2 pt-2 border-t border-emerald-950 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-amber-300">
                      {formatCurrency(prop.price)}
                    </span>
                    <StatusBadge status={prop.availability} className="text-[10px] px-1.5 py-0.5" />
                  </div>
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <PropertyFormModal
        isOpen={addPropertyModalOpen}
        onClose={() => setAddPropertyModalOpen(false)}
      />
    </div>
  );
};
