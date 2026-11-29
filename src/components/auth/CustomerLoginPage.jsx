import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { authService } from '../../services/authService';
import {
  Key,
  Mail,
  User,
  Phone,
  KeyRound,
  ArrowRight,
  Building2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';

export const CustomerLoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { setCurrentUser, addToast } = useApp();

  const [activeTab, setActiveTab] = useState('login'); // 'login' | 'register'
  const [step, setStep] = useState('form'); // 'form' | 'otp'
  const [otp, setOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(location.state?.message || '');

  const [loginEmail, setLoginEmail] = useState('');
  const [regData, setRegData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    budget_range: '$2M - $5M',
  });

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const activeEmail = activeTab === 'login' ? loginEmail : regData.email;

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');

    const cleanEmail = activeEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please provide a valid email address.');
      return;
    }

    if (activeTab === 'register' && !regData.name.trim()) {
      setError('Full name is required to register your Buyer profile.');
      return;
    }

    setIsLoading(true);
    try {
      const metadata =
        activeTab === 'register'
          ? {
              name: regData.name.trim(),
              phone: regData.phone.trim(),
              address: regData.address.trim(),
              budget_range: regData.budget_range,
            }
          : null;

      const res = await authService.sendPortalOtp('customer', cleanEmail, metadata);
      setStep('otp');
      setResendCooldown(30);
      addToast({
        type: 'success',
        title: 'Verification Code Sent',
        message:
          res?.message ||
          'If this email is eligible for the Buyer portal, a 6-digit verification code has been sent.',
      });
    } catch (err) {
      setError(err.message || 'Could not send verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');

    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Please enter the 6-digit numeric code from your email.');
      return;
    }

    setIsLoading(true);
    try {
      const registrationPayload =
        activeTab === 'register'
          ? {
              name: regData.name.trim(),
              phone: regData.phone.trim(),
              address: regData.address.trim(),
              budget_range: regData.budget_range,
            }
          : null;

      const authenticatedUser = await authService.verifyPortalOtp(
        'customer',
        activeEmail,
        cleanOtp,
        registrationPayload
      );
      setCurrentUser(authenticatedUser);

      addToast({
        type: 'success',
        title: activeTab === 'register' ? 'Client Account Activated' : 'Client Lounge Authenticated',
        message: `Welcome, ${authenticatedUser.name}. Your private portfolio and viewings are ready.`,
      });

      const target = location.state?.from || '/buyer/dashboard';
      navigate(target, { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid or expired verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || isLoading) return;
    setError('');
    setIsLoading(true);
    try {
      const metadata =
        activeTab === 'register'
          ? {
              name: regData.name.trim(),
              phone: regData.phone.trim(),
              address: regData.address.trim(),
              budget_range: regData.budget_range,
            }
          : null;
      await authService.sendPortalOtp('customer', activeEmail.trim().toLowerCase(), metadata);
      setResendCooldown(30);
      addToast({
        type: 'info',
        title: 'Code Resent',
        message: 'A fresh 6-digit verification code has been sent to your email.',
      });
    } catch (err) {
      setError(err.message || 'Could not resend verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <img
          src="https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=2000&q=80"
          alt="Waterfront Villa"
          className="w-full h-full object-cover opacity-15"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/90 to-slate-950/80" />
        <div className="absolute top-10 right-1/4 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl" />
        <div className="absolute bottom-10 left-1/4 w-96 h-96 rounded-full bg-emerald-600/10 blur-3xl" />
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4">
        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-3 group transition-transform hover:scale-105"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-amber-500/40 flex items-center justify-center text-amber-400 shadow-xl">
              <Building2 className="w-6 h-6 text-amber-400" />
            </div>
            <div className="text-left">
              <div className="flex items-center gap-1.5">
                <span className="text-2xl font-black tracking-tight text-white">LUXE</span>
                <span className="text-2xl font-light tracking-widest text-amber-500">ESTATE</span>
              </div>
              <p className="text-[10px] uppercase tracking-widest text-slate-400 font-semibold -mt-1">
                Client Lounge
              </p>
            </div>
          </Link>

          <div className="mt-6 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold backdrop-blur-md">
            <Key className="w-4 h-4 text-amber-400" />
            <span>Passwordless Buyer Access</span>
          </div>
          <h2 className="mt-3 text-2xl font-bold tracking-tight text-white">
            {step === 'otp'
              ? 'Verify 6-Digit Code'
              : activeTab === 'login'
              ? 'Buyer Lounge Sign In'
              : 'Register New Buyer Profile'}
          </h2>
          <p className="mt-1 text-xs text-slate-400 max-w-sm mx-auto">
            {step === 'otp'
              ? `Enter the 6-digit verification code sent to ${activeEmail}.`
              : activeTab === 'login'
              ? 'Enter your email to receive a one-time 6-digit verification code.'
              : 'Enter your details and verify your email with a 6-digit OTP to activate your Buyer profile.'}
          </p>

          {step === 'form' && (
            <div className="flex bg-slate-900 p-1 rounded-2xl mt-6 border border-slate-800 max-w-xs mx-auto">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setError('');
                }}
                className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  activeTab === 'login'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Buyer Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  setError('');
                }}
                className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  activeTab === 'register'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Register Profile
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 bg-slate-900/90 backdrop-blur-xl py-8 px-6 sm:px-10 shadow-2xl rounded-3xl border border-slate-800 relative">
          {error && (
            <div className="mb-6 p-4 rounded-2xl bg-rose-950/60 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          {step === 'otp' ? (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-amber-300 min-w-0">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate font-mono">{activeEmail}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep('form');
                    setOtp('');
                    setResendCooldown(0);
                    setError('');
                  }}
                  className="text-amber-400 hover:text-amber-300 font-semibold shrink-0 flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Change
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  6-Digit Verification Code *
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-lg tracking-[0.4em] text-center text-white placeholder-slate-700 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all font-mono"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || otp.length !== 6}
                className="w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>
                  {isLoading
                    ? 'Verifying Code...'
                    : activeTab === 'register'
                    ? 'Verify & Activate Buyer Profile'
                    : 'Verify & Enter Buyer Dashboard'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="text-center">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || isLoading}
                  onClick={handleResend}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 disabled:text-slate-500 cursor-pointer disabled:cursor-not-allowed"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {resendCooldown > 0
                      ? `Resend code in ${resendCooldown}s`
                      : 'Resend 6-digit code'}
                  </span>
                </button>
              </div>
            </form>
          ) : activeTab === 'login' ? (
            <form onSubmit={handleSendOtp} className="space-y-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Buyer Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="buyer@domain.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all font-mono"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{isLoading ? 'Sending Verification Code...' : 'Send 6-Digit Email OTP'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                  Full Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    value={regData.name}
                    onChange={(e) => setRegData({ ...regData, name: e.target.value })}
                    placeholder="e.g. Eleanor Vance"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-400 transition-all"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    value={regData.email}
                    onChange={(e) => setRegData({ ...regData, email: e.target.value })}
                    placeholder="name@domain.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-400 transition-all font-mono"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                    <input
                      type="tel"
                      value={regData.phone}
                      onChange={(e) => setRegData({ ...regData, phone: e.target.value })}
                      placeholder="+1 (555) 000-0000"
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                    Target Budget
                  </label>
                  <select
                    value={regData.budget_range}
                    onChange={(e) => setRegData({ ...regData, budget_range: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="$1M - $3M">$1M - $3,000,000</option>
                    <option value="$3M - $6M">$3M - $6,000,000</option>
                    <option value="$6M - $12M">$6M - $12,000,000</option>
                    <option value="$12M+">$12M+ Trophy Estates</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer mt-2 disabled:opacity-60"
              >
                <span>{isLoading ? 'Sending Verification Code...' : 'Send 6-Digit Email OTP'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="mt-8 pt-6 border-t border-slate-800/80 flex flex-col gap-2 text-center text-xs text-slate-400">
            <span>Looking for another portal?</span>
            <div className="flex items-center justify-center gap-4">
              <Link to="/admin/login" className="text-amber-400 hover:text-amber-300 font-semibold">
                Admin Command →
              </Link>
              <span>•</span>
              <Link to="/owner/login" className="text-amber-400 hover:text-amber-300 font-semibold">
                Owner Portal →
              </Link>
            </div>
          </div>
        </div>

        <div className="text-center mt-6">
          <Link to="/" className="text-xs text-slate-400 hover:text-white transition-colors">
            ← Return to LuxeEstate Public Showcase
          </Link>
        </div>
      </div>
    </div>
  );
};
