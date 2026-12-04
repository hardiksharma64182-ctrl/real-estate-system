import React from 'react';
import { useApp } from '../../context/AppContext';
import {
  LayoutDashboard,
  Building,
  Users,
  UserCheck,
  Calendar,
  CreditCard,
  Settings,
  Database,
  Home,
  LogOut,
  Sparkles,
  ShoppingBag,
} from 'lucide-react';

export const AdminSidebar = ({ activeSection, onSelectSection }) => {
  const { currentUser, logout, setActiveTab, setSupabaseModalOpen, bookings, purchaseRequests = [] } = useApp();

  const pendingCount = bookings.filter((b) => b.status === 'Pending').length;
  const pendingPurchaseCount = purchaseRequests.filter((r) => r.status === 'Pending').length;

  const menuItems = [
    { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
    { id: 'properties', label: 'Properties Catalog', icon: Building },
    { id: 'owners', label: 'Owners Management', icon: Users },
    { id: 'customers', label: 'Buyers & CRM', icon: UserCheck },
    { id: 'bookings', label: 'Tour Bookings', icon: Calendar, badge: pendingCount > 0 ? pendingCount : null },
    { id: 'purchases', label: 'Purchase Management', icon: ShoppingBag, badge: pendingPurchaseCount > 0 ? pendingPurchaseCount : null },
    { id: 'payments', label: 'Payments & Reports', icon: CreditCard },
    { id: 'settings', label: 'Users & Settings', icon: Settings },
  ];

  return (
    <aside className="w-full lg:w-68 bg-[#04110d] text-white flex flex-col justify-between shrink-0 border-b lg:border-b-0 lg:border-r border-emerald-900/60">
      <div>
        {/* Brand Header */}
        <div className="p-6 border-b border-emerald-900/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-black tracking-tight text-white">LUXE</span>
                <span className="text-base font-light tracking-[0.22em] text-amber-400">ADMIN</span>
              </div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-400/80 font-semibold">
                Executive Console
              </p>
            </div>
          </div>
        </div>

        {/* Admin User Card */}
        {currentUser && (
          <div className="p-4 mx-4 my-4 rounded-2xl bg-[#071c16] border border-emerald-900/70 flex items-center gap-3">
            <img
              src={currentUser.avatar}
              alt={currentUser.name}
              className="w-10 h-10 rounded-xl object-cover border border-amber-400/50 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{currentUser.name}</p>
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                {currentUser.role}
              </span>
            </div>
          </div>
        )}

        {/* Navigation Menu */}
        <div className="px-3 py-2 space-y-1">
          <p className="px-3 text-[10px] uppercase font-bold tracking-[0.18em] text-emerald-400/75 mb-2">
            Portfolio Control
          </p>
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-slate-950 font-extrabold shadow-md shadow-amber-500/15'
                    : 'text-slate-300 hover:text-white hover:bg-emerald-950/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-slate-950' : 'text-amber-400/80'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                      isActive ? 'bg-slate-950 text-amber-300' : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="p-4 border-t border-emerald-900/60 space-y-1.5">
        <button
          type="button"
          onClick={() => setSupabaseModalOpen(true)}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-emerald-950/70 transition-colors cursor-pointer"
        >
          <Database className="w-4 h-4 text-amber-400" />
          <span>Database &amp; Cloud Engine</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-emerald-950/70 transition-colors cursor-pointer"
        >
          <Home className="w-4 h-4 text-emerald-400" />
          <span>Public Website</span>
        </button>

        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-rose-300 hover:text-white hover:bg-rose-950/60 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-rose-400" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};
