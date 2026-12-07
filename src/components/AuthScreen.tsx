import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Upload,
  User,
  ArrowRight,
  CheckCircle2,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import type { Municipality, UserProfile } from '../types';
import { EcoLogo } from './EcoLogo';

interface AuthScreenProps {
  municipalities: Municipality[];
  onAuthenticated: (user: UserProfile, openAdmin?: boolean) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ municipalities, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');

  // Register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [municipalityId, setMunicipalityId] = useState<number>(municipalities[0]?.id || 1);
  const [barangayId, setBarangayId] = useState<number>(municipalities[0]?.barangays[0]?.id || 1);
  const [address, setAddress] = useState('');
  const [roleSlug, setRoleSlug] = useState('community_member');
  const [avatarUrl, setAvatarUrl] = useState('');

  // Admin Portal modal state
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminClaimed, setAdminClaimed] = useState<boolean>(true);
  const [hasEnvPasscode, setHasEnvPasscode] = useState<boolean>(false);
  const [adminName, setAdminName] = useState('Provincial Admin');
  const [adminPassword, setAdminPassword] = useState('');

  // Social OAuth state
  const [oauthLoading, setOauthLoading] = useState<'google' | 'facebook' | null>(null);
  const [oauthSetupModal, setOauthSetupModal] = useState<{
    provider: 'google' | 'facebook';
    callbackUrl: string;
  } | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      if (
        origin !== window.location.origin &&
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost')
      ) {
        return;
      }

      const data = event.data as
        | { type?: string; provider?: string; code?: string; error?: string }
        | undefined;
      if (!data || !data.type) return;

      if (data.type === 'ECOHUB_OAUTH_ERROR') {
        setOauthLoading(null);
        setError(data.error || 'Unable to complete social sign-in.');
        return;
      }

      if (data.type === 'ECOHUB_OAUTH_SUCCESS' && data.code) {
        setOauthLoading((data.provider as 'google' | 'facebook') || 'google');
        setError(null);
        try {
          const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/oauth/exchange', {
            method: 'POST',
            body: JSON.stringify({ code: data.code }),
          });
          setAuthToken(res.token);
          onAuthenticated(res.user, false);
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : 'Unable to finish social sign-in.');
        } finally {
          setOauthLoading(null);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onAuthenticated]);

  useEffect(() => {
    if (municipalities.length > 0 && !municipalities.some((m) => m.id === municipalityId)) {
      setMunicipalityId(municipalities[0].id);
      if (municipalities[0].barangays.length > 0) {
        setBarangayId(municipalities[0].barangays[0].id);
      }
    }
  }, [municipalities, municipalityId]);

  const selectedMuni = municipalities.find((m) => m.id === municipalityId);
  const availableBarangays = selectedMuni?.barangays || [];

  const handleMunicipalityChange = (nextMuniId: number) => {
    setMunicipalityId(nextMuniId);
    const muni = municipalities.find((m) => m.id === nextMuniId);
    if (muni && muni.barangays.length > 0) {
      setBarangayId(muni.barangays[0].id);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Profile picture must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, data.user.role_slug === 'admin');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoMaria = async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/demo-citizen', {
        method: 'POST',
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to open citizen workspace.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (regPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email: regEmail,
          phoneNumber,
          password: regPassword,
          municipalityId,
          barangayId,
          address,
          avatarUrl,
          roleSlug,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const openAdminModal = async () => {
    setError(null);
    setAdminPassword('');
    try {
      const status = await apiFetch<{ claimed: boolean; hasEnvPasscode: boolean }>('/api/auth/admin-status');
      setAdminClaimed(status.claimed);
      setHasEnvPasscode(status.hasEnvPasscode);
    } catch {
      setAdminClaimed(true);
    }
    setAdminModalOpen(true);
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (!adminClaimed && !hasEnvPasscode) {
        const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/claim-admin', {
          method: 'POST',
          body: JSON.stringify({ password: adminPassword, fullName: adminName }),
        });
        setAuthToken(data.token);
        setAdminModalOpen(false);
        onAuthenticated(data.user, true);
      } else {
        const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'admin@ecohubmindoro.ph', password: adminPassword }),
        });
        setAuthToken(data.token);
        setAdminModalOpen(false);
        onAuthenticated(data.user, true);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthSignIn = async (provider: 'google' | 'facebook') => {
    setError(null);
    setOauthLoading(provider);
    try {
      const response = await fetch(`/api/auth/oauth/${provider}/url`);
      const data = (await response.json()) as {
        url?: string;
        setupRequired?: boolean;
        callbackUrl?: string;
        error?: string;
      };

      if (!response.ok || !data.url) {
        if (data.setupRequired) {
          setCopiedUri(false);
          setOauthSetupModal({
            provider,
            callbackUrl:
              data.callbackUrl || `${window.location.origin}/api/auth/oauth/${provider}/callback`,
          });
          setOauthLoading(null);
          return;
        }
        throw new Error(data.error || 'Unable to start social sign-in.');
      }

      const authWindow = window.open(
        data.url,
        'ecohub_oauth_popup',
        'width=540,height=680,menubar=no,toolbar=no'
      );

      if (!authWindow) {
        setError('Popup was blocked by your browser. Please allow popups for this site and try again.');
        setOauthLoading(null);
        return;
      }

      const pollTimer = window.setInterval(() => {
        if (authWindow.closed) {
          window.clearInterval(pollTimer);
          setOauthLoading((prev) => (prev === provider ? null : prev));
        }
      }, 450);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Social sign-in failed.');
      setOauthLoading(null);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-900 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Full-Bleed Natural Oriental Mindoro Coastal Backdrop (Zero Green Tint) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <img
          src="/src/assets/images/hero_mindoro_clean_1796635565556.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center"
        />
        {/* Clean neutral scrim for text legibility without green color cast */}
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/70 via-slate-950/35 to-slate-950/55 lg:bg-gradient-to-r lg:from-slate-950/75 lg:via-slate-950/40 lg:to-slate-950/20" />
      </div>

      {/* Centered Split Container */}
      <div className="relative z-10 w-full max-w-6xl mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 lg:gap-10 px-4 sm:px-8 lg:px-10 py-5 lg:py-8 min-h-screen">
        {/* Left Hero Column (Desktop Showcase / Mobile Compact Banner) */}
        <div className="lg:w-[50%] text-white flex flex-col justify-between lg:min-h-[520px]">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-1 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25">
                <EcoLogo size={38} />
              </div>
              <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap drop-shadow-sm">
                EcoHub Mindoro
              </span>
            </div>
            <button
              type="button"
              onClick={openAdminModal}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-xs font-medium text-white border border-white/25 transition-colors min-h-[40px] whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-white" />
              Admin Portal
            </button>
          </div>

          <div className="my-5 lg:my-8 max-w-md">
            <p className="text-xs font-medium text-white/85 tracking-wide mb-2.5">
              Oriental Mindoro · Community Environmental Platform
            </p>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-[38px] font-bold leading-[1.15] text-white [text-wrap:balance] drop-shadow-sm">
              Together for a Cleaner and Greener Mindoro.
            </h1>
            <p className="mt-3 text-sm sm:text-[15px] text-white/90 leading-relaxed">
              Report uncollected garbage with GPS precision, track municipal truck schedules across all 15 LGUs, join coastal clean-up drives, and consult EcoBot AI.
            </p>
          </div>

          <div className="hidden lg:grid grid-cols-3 gap-5 pt-5 border-t border-white/25 text-xs">
            <div>
              <p className="font-mono text-lg font-bold text-white tabular-nums">15 LGUs</p>
              <p className="text-white/80 mt-0.5">Calapan &amp; 14 Towns</p>
            </div>
            <div>
              <p className="font-mono text-lg font-bold text-white tabular-nums">RA 9003</p>
              <p className="text-white/80 mt-0.5">Segregation Ready</p>
            </div>
            <div>
              <p className="font-mono text-lg font-bold text-white tabular-nums">EcoBot AI</p>
              <p className="text-white/80 mt-0.5">24/7 Eco Guidance</p>
            </div>
          </div>
        </div>

        {/* Right Auth Form Panel (Compact Proportional Card) */}
        <div className="w-full lg:w-[420px] shrink-0 flex items-center justify-center">
          <div className="w-full max-w-[420px] bg-white/95 backdrop-blur-xl rounded-2xl border border-white/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.35)] p-5 sm:p-6">
            {/* Segmented Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0FDF4] rounded-xl border border-emerald-950/10 mb-4">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors min-h-[40px] ${
                  mode === 'login' ? 'bg-[#15803D] text-white shadow-sm' : 'text-[#64748B] hover:text-[#1F2937]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors min-h-[40px] ${
                  mode === 'register' ? 'bg-[#15803D] text-white shadow-sm' : 'text-[#64748B] hover:text-[#1F2937]'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="mb-3.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-[#DC2626]">
                {error}
              </div>
            )}

            {notice && (
              <div className="mb-3.5 p-3 rounded-xl bg-[#DCFCE7] border border-emerald-300 text-xs sm:text-sm text-[#064E3B] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#15803D]" />
                <span>{notice}</span>
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1F2937]">Welcome back</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">Sign in to your EcoHub Mindoro account.</p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="maria@ecohubmindoro.ph"
                      className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 focus:border-[#15803D] min-h-[42px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showLoginPw ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-10 py-2 rounded-xl border border-slate-200 bg-white text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 focus:border-[#15803D] min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPw(!showLoginPw)}
                      aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#1F2937] min-w-[36px] min-h-[36px] flex items-center justify-center"
                    >
                      {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 text-[#64748B] cursor-pointer min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#15803D] focus:ring-[#15803D]"
                    />
                    <span>Remember Me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setForgotOpen(true)}
                    className="text-[#15803D] font-medium hover:underline min-h-[36px]"
                  >
                    Forgot Password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading || oauthLoading !== null}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-60"
                >
                  <span>{loading ? 'Signing in...' : 'Login'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {/* Social Sign-In Options */}
                <div className="pt-1">
                  <div className="relative flex items-center justify-center my-1.5">
                    <div className="w-full border-t border-slate-200" />
                    <span className="bg-white px-2.5 text-[11px] text-[#64748B] whitespace-nowrap">
                      or continue with
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 mt-2">
                    <button
                      type="button"
                      disabled={loading || oauthLoading !== null}
                      onClick={() => void handleOAuthSignIn('google')}
                      className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#1F2937] font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 min-h-[42px] disabled:opacity-60"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                        />
                      </svg>
                      <span>{oauthLoading === 'google' ? 'Connecting...' : 'Google'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={loading || oauthLoading !== null}
                      onClick={() => void handleOAuthSignIn('facebook')}
                      className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#1F2937] font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 min-h-[42px] disabled:opacity-60"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#1877F2"
                          d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073c0 6.026 4.388 11.021 10.125 11.927v-8.437H7.078v-3.49h3.047V9.413c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.971H15.83c-1.491 0-1.956.931-1.956 1.886v2.264h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"
                        />
                      </svg>
                      <span>{oauthLoading === 'facebook' ? 'Connecting...' : 'Facebook'}</span>
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={loading || oauthLoading !== null}
                    onClick={handleDemoMaria}
                    className="w-full py-2 px-3.5 rounded-xl bg-[#DCFCE7] hover:bg-emerald-200/70 text-[#064E3B] font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 min-h-[42px]"
                  >
                    <img
                      src="/src/assets/images/avatar_maria_1796635567373.jpg"
                      alt="Maria Santos"
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover"
                    />
                    <span>Instant Preview: Maria Santos</span>
                  </button>
                </div>
              </form>
            ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1F2937]">Join EcoHub Mindoro</h2>
                <p className="text-xs text-[#64748B] mt-0.5">Register as a resident, barangay staff, or collector.</p>
              </div>

              <div className="flex items-center gap-4 py-1">
                <div className="w-14 h-14 rounded-2xl bg-[#F0FDF4] border border-emerald-950/15 overflow-hidden flex items-center justify-center shrink-0">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Profile preview" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-6 h-6 text-[#15803D]" />
                  )}
                </div>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#1F2937] hover:bg-[#F0FDF4] cursor-pointer min-h-[44px]">
                  <Upload className="w-4 h-4 text-[#15803D]" />
                  <span>Upload Profile Picture</span>
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Juan Dela Cruz"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Role</label>
                  <select
                    value={roleSlug}
                    onChange={(e) => setRoleSlug(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                  >
                    <option value="community_member">Community Member</option>
                    <option value="barangay_staff">Barangay Staff</option>
                    <option value="garbage_collector">Garbage Collector</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="juan@mindoro.ph"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Phone Number</label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+63 917 000 0000"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Municipality / City</label>
                  <select
                    value={municipalityId}
                    onChange={(e) => handleMunicipalityChange(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                  >
                    {municipalities.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Barangay</label>
                  <select
                    value={barangayId}
                    onChange={(e) => setBarangayId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                  >
                    {availableBarangays.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1">Complete Address</label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="House No., Street, Purok"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Password</label>
                  <div className="relative">
                    <input
                      type={showRegPw ? 'text' : 'password'}
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full px-3.5 pr-10 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPw(!showRegPw)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B]"
                      aria-label="Toggle password"
                    >
                      {showRegPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Confirm Password</label>
                  <input
                    type={showRegPw ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 min-h-[44px]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || oauthLoading !== null}
                className="w-full py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white font-semibold text-sm transition-colors min-h-[48px] disabled:opacity-60"
              >
                {loading ? 'Creating account...' : 'Create Account'}
              </button>

              <div className="pt-1">
                <div className="relative flex items-center justify-center my-2">
                  <div className="w-full border-t border-slate-200" />
                  <span className="bg-white/95 px-3 text-xs text-[#64748B] whitespace-nowrap">
                    or sign up with
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-2.5">
                  <button
                    type="button"
                    disabled={loading || oauthLoading !== null}
                    onClick={() => void handleOAuthSignIn('google')}
                    className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#1F2937] font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 min-h-[42px] disabled:opacity-60"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                    <span>Google</span>
                  </button>

                  <button
                    type="button"
                    disabled={loading || oauthLoading !== null}
                    onClick={() => void handleOAuthSignIn('facebook')}
                    className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#1F2937] font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 min-h-[42px] disabled:opacity-60"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#1877F2"
                        d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073c0 6.026 4.388 11.021 10.125 11.927v-8.437H7.078v-3.49h3.047V9.413c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.971H15.83c-1.491 0-1.956.931-1.956 1.886v2.264h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"
                      />
                    </svg>
                    <span>Facebook</span>
                  </button>
                </div>
              </div>
            </form>
            )}
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-lg font-bold text-[#1F2937]">Reset Password</h3>
              <button type="button" onClick={() => setForgotOpen(false)} className="p-2 text-[#64748B] hover:text-[#1F2937]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#64748B] mb-4">
              Enter your registered Oriental Mindoro email address to receive password reset instructions.
            </p>
            <input
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="name@ecohubmindoro.ph"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm mb-4 min-h-[44px]"
            />
            <button
              type="button"
              onClick={() => {
                setForgotOpen(false);
                setNotice(`Password reset instructions prepared for ${forgotEmail || 'your account'}.`);
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#15803D] text-white text-sm font-semibold min-h-[44px]"
            >
              Send Reset Link
            </button>
          </div>
        </div>
      )}

      {/* Admin Portal Setup / Login Modal */}
      {adminModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-[#15803D]" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#1F2937]">
                    {!adminClaimed && !hasEnvPasscode ? 'First-Run Admin Setup' : 'Administrator Sign-In'}
                  </h3>
                  <p className="text-xs text-[#64748B]">Web Governance & Analytics Console</p>
                </div>
              </div>
              <button type="button" onClick={() => setAdminModalOpen(false)} className="p-2 text-[#64748B] hover:text-[#1F2937]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626]">{error}</div>
            )}

            <form onSubmit={handleAdminSubmit} className="space-y-4">
              {!adminClaimed && !hasEnvPasscode ? (
                <>
                  <p className="text-sm text-[#64748B]">
                    Set the initial Administrator password for <span className="font-medium text-[#1F2937]">admin@ecohubmindoro.ph</span>. This locks automatically once claimed.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-[#1F2937] mb-1">Administrator Display Name</label>
                    <input
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                    />
                  </div>
                </>
              ) : (
                <p className="text-sm text-[#64748B]">
                  Sign in as <span className="font-medium text-[#1F2937]">admin@ecohubmindoro.ph</span> to access the Provincial Administrator Dashboard.
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1">
                  {!adminClaimed && !hasEnvPasscode ? 'Create Admin Password (min 6 chars)' : 'Admin Password'}
                </label>
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-[#064E3B] hover:bg-[#15803D] text-white text-sm font-semibold transition-colors min-h-[46px]"
              >
                {loading
                  ? 'Verifying...'
                  : !adminClaimed && !hasEnvPasscode
                  ? 'Claim Admin Account & Open Dashboard'
                  : 'Open Administrator Dashboard'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* OAuth Provider Setup Instructions Modal */}
      {oauthSetupModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#1F2937]">
                Configure {oauthSetupModal.provider === 'google' ? 'Google' : 'Facebook'} Sign-In
              </h3>
              <button
                type="button"
                onClick={() => setOauthSetupModal(null)}
                aria-label="Close modal"
                className="p-2 text-[#64748B] hover:text-[#1F2937]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#64748B] leading-relaxed">
              Add your {oauthSetupModal.provider === 'google' ? 'Google Cloud' : 'Meta for Developers'} OAuth credentials in AI Studio Secrets and register this callback URL:
            </p>

            <div className="p-3 rounded-xl bg-[#F0FDF4] border border-emerald-950/10 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-[#064E3B]">Authorized Redirect URI</p>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(oauthSetupModal.callbackUrl);
                    setCopiedUri(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] hover:underline"
                >
                  {copiedUri ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUri ? 'Copied' : 'Copy URI'}</span>
                </button>
              </div>
              <p className="font-mono text-[11px] text-[#1F2937] break-all select-all">
                {oauthSetupModal.callbackUrl}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs text-[#1F2937]">
              <p className="font-semibold text-[#1F2937]">Required Secrets</p>
              {oauthSetupModal.provider === 'google' ? (
                <p className="font-mono text-[11px] text-[#64748B]">
                  GOOGLE_CLIENT_ID &amp; GOOGLE_CLIENT_SECRET
                </p>
              ) : (
                <p className="font-mono text-[11px] text-[#64748B]">
                  FACEBOOK_APP_ID &amp; FACEBOOK_APP_SECRET
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setOauthSetupModal(null)}
              className="w-full py-2.5 px-4 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white text-sm font-semibold min-h-[44px]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
