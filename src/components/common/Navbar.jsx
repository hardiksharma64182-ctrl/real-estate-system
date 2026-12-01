import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { getSupabaseConfig } from '../../services/supabaseClient';
import { ThemeSelector } from './ThemeSelector';
import {
  Building2,
  Database,
  Calendar,
  LogOut,
  Shield,
  Briefcase,
  Key,
  Menu,
  X,
  ChevronDown,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

export const Navbar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    currentUser,
    logout,
    setSupabaseModalOpen,
    setMyBookingsModalOpen,
    bookings,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [loginMenuOpen, setLoginMenuOpen] = useState(false);
  const loginDropdownRef = useRef(null);
  const userDropdownRef = useRef(null);
  const config = getSupabaseConfig();

  useEffect(() => {
    const handleOutside = (e) => {
      if (loginDropdownRef.current && !loginDropdownRef.current.contains(e.target)) {
        setLoginMenuOpen(false);
      }
      if (userDropdownRef.current && !userDropdownRef.current.contains(e.target)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const pendingBookingsCount = bookings.filter((b) => b.status === 'Pending').length;

  const navLinks = [
    { to: '/', label: 'Home' },
    { to: '/properties', label: 'Properties' },
    { to: '/owners', label: 'Owners' },
    { to: '/customers', label: 'Buyers' },
    {
      to: '/bookings',
      label: 'Bookings',
      badge: currentUser?.role === 'admin' && pendingBookingsCount > 0 ? pendingBookingsCount : null,
    },
  ];

  const getDashboardPath = () => {
    if (!currentUser) return '/buyer/login';
    if (currentUser.role === 'admin') return '/admin';
    if (currentUser.role === 'owner') return '/owner/dashboard';
    return '/buyer/dashboard';
  };

  const getDashboardLabel = () => {
    if (!currentUser) return 'Sign In';
    if (currentUser.role === 'admin') return 'Admin Dashboard';
    if (currentUser.role === 'owner') return 'Owner Dashboard';
    return 'Buyer Dashboard';
  };

  const getRoleDisplayLabel = (role) => {
    if (role === 'customer') return 'Buyer';
    if (role === 'owner') return 'Owner';
    if (role === 'admin') return 'Admin';
    return role;
  };

  return (
    <header className="sticky top-0 z-40 bg-[#04110d]/90 backdrop-blur-xl border-b border-emerald-900/50 shadow-[0_10px_40px_-15px_rgba(0,0,0,0.8)] transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Brand Logo */}
          <Link to="/" className="flex items-center gap-3.5 group">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-950 to-[#02120e] border border-amber-400/40 flex items-center justify-center text-amber-400 shadow-lg group-hover:border-amber-400 group-hover:scale-105 transition-all duration-300">
              <Building2 className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xl font-black tracking-tight text-white">LUXE</span>
                <span className="text-xl font-light tracking-[0.22em] text-amber-400">ESTATE</span>
              </div>
              <p className="text-[9px] uppercase tracking-[0.26em] text-emerald-300/70 font-semibold -mt-0.5">
                Private Realty Portfolio
              </p>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1.5">
            {navLinks.map((link) => {
              const isActive =
                link.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(link.to);

              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`relative px-3.5 py-2 text-xs uppercase tracking-wider font-semibold rounded-xl transition-all duration-200 ${
                    isActive
                      ? 'text-amber-300 bg-emerald-950/90 border border-amber-400/30 shadow-inner'
                      : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {link.label}
                    {link.badge && (
                      <span className="inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-bold text-slate-950 bg-amber-400 rounded-full">
                        {link.badge}
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}

            {currentUser && (
              <Link
                to={getDashboardPath()}
                className="ml-2 px-4 py-2 text-xs font-bold rounded-xl bg-gradient-to-r from-amber-500/20 to-emerald-500/15 border border-amber-400/35 text-amber-300 hover:border-amber-400 hover:text-amber-200 transition-all flex items-center gap-1.5"
              >
                {currentUser.role === 'admin' && <Shield className="w-3.5 h-3.5 text-amber-400" />}
                {currentUser.role === 'owner' && <Briefcase className="w-3.5 h-3.5 text-emerald-400" />}
                {currentUser.role === 'customer' && <Key className="w-3.5 h-3.5 text-amber-400" />}
                <span>{getDashboardLabel()}</span>
              </Link>
            )}
          </nav>

          {/* Right Controls */}
          <div className="hidden md:flex items-center gap-2.5">
            <ThemeSelector />

            <button
              onClick={() => setSupabaseModalOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border border-emerald-800/70 hover:border-amber-400/50 bg-[#081d17] text-slate-200 transition-all cursor-pointer"
              title="Manage Database & Supabase Connection"
            >
              <div
                className={`w-2 h-2 rounded-full ${
                  config.isConfigured ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="font-mono text-[11px]">
                {config.isConfigured ? 'Supabase Live' : 'Offline'}
              </span>
              <Database className="w-3.5 h-3.5 text-emerald-400/80" />
            </button>

            <button
              onClick={() => {
                if (currentUser?.role === 'customer') {
                  navigate('/buyer/dashboard');
                } else {
                  setMyBookingsModalOpen(true);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:text-amber-300 hover:bg-white/5 transition-colors cursor-pointer"
              title="View Scheduled Property Tours"
            >
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>Tours</span>
            </button>

            {currentUser ? (
              <div className="relative" ref={userDropdownRef}>
                <button
                  onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                  className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full border border-amber-400/30 hover:border-amber-400/60 bg-[#081d17] transition-all cursor-pointer"
                >
                  <img
                    src={currentUser.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80'}
                    alt={currentUser.name}
                    className="w-7 h-7 rounded-full object-cover border border-amber-400/60"
                  />
                  <div className="text-left text-xs">
                    <p className="font-semibold text-white leading-tight">
                      {currentUser.name.split(' ')[0]}
                    </p>
                    <span className="text-[10px] uppercase font-bold text-amber-400 tracking-wider">
                      {getRoleDisplayLabel(currentUser.role)}
                    </span>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {userDropdownOpen && (
                  <div className="absolute right-0 mt-2.5 w-68 bg-[#071813] rounded-2xl shadow-2xl border border-emerald-800/80 py-2.5 z-50 animate-in fade-in slide-in-from-top-2">
                    <div className="px-4 py-2.5 border-b border-emerald-900/60">
                      <p className="text-xs font-bold text-white">{currentUser.name}</p>
                      <p className="text-[11px] text-slate-400 truncate">{currentUser.email}</p>
                      <span className="inline-block mt-1.5 text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300">
                        {getRoleDisplayLabel(currentUser.role)} Account
                      </span>
                    </div>

                    <Link
                      to={getDashboardPath()}
                      onClick={() => setUserDropdownOpen(false)}
                      className="w-full text-left px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-950/80 flex items-center justify-between transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        {getDashboardLabel()}
                      </span>
                      <ArrowRight className="w-3 h-3 text-amber-400" />
                    </Link>

                    <div className="px-4 py-2.5 border-t border-emerald-900/60 bg-black/25">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                        Role Portals
                      </span>
                      <div className="space-y-1.5 text-xs">
                        <Link
                          to="/admin/login"
                          onClick={() => setUserDropdownOpen(false)}
                          className="flex items-center gap-2 text-slate-300 hover:text-amber-300 font-medium"
                        >
                          <Shield className="w-3 h-3 text-amber-400" />
                          <span>Admin Portal</span>
                        </Link>
                        <Link
                          to="/owner/login"
                          onClick={() => setUserDropdownOpen(false)}
                          className="flex items-center gap-2 text-slate-300 hover:text-emerald-300 font-medium"
                        >
                          <Briefcase className="w-3 h-3 text-emerald-400" />
                          <span>Owner Portal</span>
                        </Link>
                        <Link
                          to="/buyer/login"
                          onClick={() => setUserDropdownOpen(false)}
                          className="flex items-center gap-2 text-slate-300 hover:text-amber-300 font-medium"
                        >
                          <Key className="w-3 h-3 text-amber-400" />
                          <span>Buyer Portal</span>
                        </Link>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-emerald-900/60">
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          logout();
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-rose-400 hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer font-semibold"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="relative" ref={loginDropdownRef}>
                <button
                  type="button"
                  onClick={() => setLoginMenuOpen(!loginMenuOpen)}
                  className="px-4 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 rounded-xl transition-all shadow-lg shadow-amber-500/15 flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Portal Sign In</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-950" />
                </button>

                {loginMenuOpen && (
                  <div className="absolute right-0 mt-2.5 w-68 bg-[#071813] rounded-2xl shadow-2xl border border-emerald-800/80 py-2.5 z-50 animate-in fade-in slide-in-from-top-2">
                    <div className="px-4 py-1.5 border-b border-emerald-900/60">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/90">
                        Select Access Portal
                      </span>
                    </div>

                    <Link
                      to="/admin/login"
                      onClick={() => setLoginMenuOpen(false)}
                      className="p-3 hover:bg-emerald-950/80 flex items-start gap-3 transition-colors group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
                        <Shield className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white group-hover:text-amber-300">
                          Admin Login
                        </p>
                        <p className="text-[11px] text-slate-400">Executive control console</p>
                      </div>
                    </Link>

                    <Link
                      to="/owner/login"
                      onClick={() => setLoginMenuOpen(false)}
                      className="p-3 hover:bg-emerald-950/80 flex items-start gap-3 transition-colors group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center shrink-0">
                        <Briefcase className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white group-hover:text-emerald-300">
                          Owner Login
                        </p>
                        <p className="text-[11px] text-slate-400">Manage properties & requests</p>
                      </div>
                    </Link>

                    <Link
                      to="/buyer/login"
                      onClick={() => setLoginMenuOpen(false)}
                      className="p-3 hover:bg-emerald-950/80 flex items-start gap-3 transition-colors group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-400/25 text-amber-300 flex items-center justify-center shrink-0">
                        <Key className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white group-hover:text-amber-300">
                          Buyer Login & Register
                        </p>
                        <p className="text-[11px] text-slate-400">Browse estates, favourites & tours</p>
                      </div>
                    </Link>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-slate-300 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-emerald-900/60 bg-[#04110d] px-4 pt-4 pb-6 space-y-2.5">
          <div className="py-2 border-b border-emerald-900/60 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Palette</span>
            <ThemeSelector />
          </div>

          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-200 hover:bg-emerald-950/80 hover:text-amber-300"
            >
              {link.label}
            </Link>
          ))}

          {currentUser ? (
            <div className="pt-3 border-t border-emerald-900/60 space-y-2">
              <Link
                to={getDashboardPath()}
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center block py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 rounded-xl text-xs font-bold"
              >
                Go to {getDashboardLabel()}
              </Link>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="w-full py-2.5 text-xs font-bold text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded-xl"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <div className="pt-3 border-t border-emerald-900/60 space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block mb-1">
                Access Portals
              </span>
              <Link
                to="/admin/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 py-2.5 px-3 bg-[#081d17] border border-emerald-900/70 rounded-xl text-xs font-bold text-white"
              >
                <Shield className="w-4 h-4 text-amber-400" />
                <span>Admin Portal</span>
              </Link>
              <Link
                to="/owner/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 py-2.5 px-3 bg-[#081d17] border border-emerald-900/70 rounded-xl text-xs font-bold text-white"
              >
                <Briefcase className="w-4 h-4 text-emerald-400" />
                <span>Owner Portal</span>
              </Link>
              <Link
                to="/buyer/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 py-2.5 px-3 bg-[#081d17] border border-emerald-900/70 rounded-xl text-xs font-bold text-white"
              >
                <Key className="w-4 h-4 text-amber-400" />
                <span>Buyer Portal</span>
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
};
