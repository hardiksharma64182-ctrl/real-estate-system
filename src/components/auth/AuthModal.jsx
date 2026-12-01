import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { Building2, Lock, ShieldCheck, Home, User, X, ArrowRight } from 'lucide-react';

export const AuthModal = () => {
  const { authModalOpen, setAuthModalOpen } = useApp();
  const navigate = useNavigate();

  if (!authModalOpen) return null;

  const goToPortal = (path) => {
    setAuthModalOpen(false);
    navigate(path);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden">
        <div className="bg-slate-900 text-white p-6 relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-amber-500/20 blur-2xl pointer-events-none" />
          <button
            onClick={() => setAuthModalOpen(false)}
            className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Building2 className="w-4 h-4" />
            </div>
            <span className="text-xs uppercase tracking-widest text-amber-400 font-semibold">
              LuxeEstate Portals
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight">Portal Sign In</h2>
          <p className="text-xs text-slate-300 mt-1">
            Select your portal to authenticate securely with your email and password.
          </p>
        </div>

        <div className="p-6 space-y-3">
          <button
            type="button"
            onClick={() => goToPortal('/buyer/login')}
            className="w-full p-4 rounded-xl border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 transition-all flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <User className="w-5 h-5 text-amber-600" />
              <div>
<<<<<<< HEAD
                <div className="text-sm font-bold text-slate-900">Buyer Login</div>
                <div className="text-xs text-slate-500">Sign in or register Buyer Profile via Email OTP</div>
=======
                <div className="text-sm font-bold text-slate-900">Buyer Lounge</div>
                <div className="text-xs text-slate-500">Sign in or register with email & password</div>
>>>>>>> b7a801e2cb52ecbc9f148ab64a774b8934abd39b
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => goToPortal('/owner/login')}
            className="w-full p-4 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 transition-all flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Home className="w-5 h-5 text-emerald-600" />
              <div>
                <div className="text-sm font-bold text-slate-900">Owner Portal</div>
                <div className="text-xs text-slate-500">Sign in to manage properties & bookings</div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => goToPortal('/admin/login')}
            className="w-full p-4 rounded-xl border border-slate-200 hover:border-slate-400 hover:bg-slate-50 transition-all flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-slate-700" />
              <div>
                <div className="text-sm font-bold text-slate-900">Admin Console</div>
                <div className="text-xs text-slate-500">Authorized administrators sign in</div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </button>

          <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <Lock className="w-3.5 h-3.5" />
            <span>Protected by email & password authentication</span>
          </div>
        </div>
      </div>
    </div>
  );
};
