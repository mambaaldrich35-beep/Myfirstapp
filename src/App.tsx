import React, { useCallback, useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Bell,
  Bot,
  Calendar,
  Camera,
  Home,
  Map as MapIcon,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './api';
import type {
  AppNotification,
  CleanupEvent,
  CollectionSchedule,
  EnvironmentalActivity,
  GarbageReport,
  MobileTab,
  Municipality,
  SubView,
  UserProfile,
} from './types';
import { EcoLogo } from './components/EcoLogo';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen } from './components/AuthScreen';
import { HomeScreen } from './components/HomeScreen';
import { ReportGarbageScreen } from './components/ReportGarbageScreen';
import { GarbageMapScreen } from './components/GarbageMapScreen';
import { CollectionScheduleScreen } from './components/CollectionScheduleScreen';
import { CleanupEventsScreen } from './components/CleanupEventsScreen';
import { EcoBotScreen } from './components/EcoBotScreen';
import { NotificationsScreen } from './components/NotificationsScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { AdminDashboard } from './components/AdminDashboard';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspace, setWorkspace] = useState<'mobile' | 'admin'>('mobile');

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [impact, setImpact] = useState({ totalReports: 0, cleanedAreas: 0, communityMembers: 0 });
  const [reports, setReports] = useState<GarbageReport[]>([]);
  const [schedules, setSchedules] = useState<CollectionSchedule[]>([]);
  const [events, setEvents] = useState<CleanupEvent[]>([]);
  const [announcements, setAnnouncements] = useState<EnvironmentalActivity[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [activeTab, setActiveTab] = useState<MobileTab>('home');
  const [subView, setSubView] = useState<SubView>(null);
  const [mapReportCoords, setMapReportCoords] = useState<{ lat?: number; lng?: number }>({});

  // Admin auth modal when triggered from Profile
  const [adminGateOpen, setAdminGateOpen] = useState(false);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);
  const [adminName, setAdminName] = useState('Provincial Admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  useEffect(() => {
    apiFetch<{ municipalities: Municipality[] }>('/api/municipalities')
      .then((res) => setMunicipalities(res.municipalities))
      .catch(() => {});
  }, []);

  const refreshAppData = useCallback(async () => {
    if (!user) return;
    try {
      const [meRes, dashRes, repRes, schRes, evRes, notifRes] = await Promise.all([
        apiFetch<{ user: UserProfile }>('/api/auth/me'),
        apiFetch<{
          impact: { totalReports: number; cleanedAreas: number; communityMembers: number };
          announcements: EnvironmentalActivity[];
        }>('/api/dashboard/summary'),
        apiFetch<{ reports: GarbageReport[] }>('/api/reports'),
        apiFetch<{ schedules: CollectionSchedule[] }>('/api/schedules'),
        apiFetch<{ events: CleanupEvent[] }>('/api/events'),
        apiFetch<{ notifications: AppNotification[] }>('/api/notifications'),
      ]);
      setUser(meRes.user);
      setImpact(dashRes.impact);
      setAnnouncements(dashRes.announcements);
      setReports(repRes.reports);
      setSchedules(schRes.schedules);
      setEvents(evRes.events);
      setNotifications(notifRes.notifications);
    } catch {
      // ignore transient network errors
    }
  }, [user?.id]);

  useEffect(() => {
    if (user) {
      refreshAppData();
    }
  }, [user?.id, refreshAppData]);

  const handleAuthenticated = (loggedUser: UserProfile, openAdmin = false) => {
    setUser(loggedUser);
    setWorkspace(openAdmin && loggedUser.role_slug === 'admin' ? 'admin' : 'mobile');
    setActiveTab('home');
    setSubView(null);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setWorkspace('mobile');
    setActiveTab('home');
    setSubView(null);
  };

  const handleOpenAdminPortal = async () => {
    if (user?.role_slug === 'admin') {
      setWorkspace('admin');
      return;
    }
    setAdminError(null);
    setAdminPassword('');
    try {
      const status = await apiFetch<{ claimed: boolean; hasEnvPasscode: boolean }>('/api/auth/admin-status');
      setAdminClaimed(status.claimed);
      setHasEnvPasscode(status.hasEnvPasscode);
    } catch {
      setAdminClaimed(true);
    }
    setAdminGateOpen(true);
  };

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    try {
      if (!adminClaimed && !hasEnvPasscode) {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/claim-admin', {
          method: 'POST',
          body: JSON.stringify({ password: adminPassword, fullName: adminName }),
        });
        setAuthToken(res.token);
        setUser(res.user);
        setAdminGateOpen(false);
        setWorkspace('admin');
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'admin@ecohubmindoro.ph', password: adminPassword }),
        });
        setAuthToken(res.token);
        setUser(res.user);
        setAdminGateOpen(false);
        setWorkspace('admin');
      }
    } catch (err: unknown) {
      setAdminError(err instanceof Error ? err.message : 'Unable to authenticate as Administrator.');
    }
  };

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const quotaBanner = gmpQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (showSplash) {
    return (
      <>
        {quotaBanner}
        <SplashScreen onComplete={() => setShowSplash(false)} />
      </>
    );
  }

  if (!user) {
    return (
      <>
        {quotaBanner}
        <AuthScreen municipalities={municipalities} onAuthenticated={handleAuthenticated} />
      </>
    );
  }

  if (workspace === 'admin' && user.role_slug === 'admin') {
    return (
      <APIProvider apiKey={mapsApiKey} libraries={['places', 'marker']} language="en" region="PH">
        {quotaBanner}
        <AdminDashboard
          currentUser={user}
          municipalities={municipalities}
          onSwitchToMobile={() => setWorkspace('mobile')}
          onLogout={handleLogout}
          onDataChanged={refreshAppData}
        />
      </APIProvider>
    );
  }

  const navigateTab = (tab: MobileTab) => {
    setSubView(null);
    setActiveTab(tab);
  };

  const navigateSub = (sub: SubView) => {
    setSubView(sub);
  };

  const bottomNavItems: Array<{ id: MobileTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'map', label: 'Map', icon: MapIcon },
    { id: 'chat', label: 'AI Chat', icon: Bot },
    { id: 'notifications', label: 'Alerts', icon: Bell },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const renderMainContent = () => {
    if (subView === 'report' || subView === 'my-reports') {
      return (
        <ReportGarbageScreen
          user={user}
          municipalities={municipalities}
          initialTab={subView === 'my-reports' ? 'my-reports' : 'submit'}
          initialLat={mapReportCoords.lat}
          initialLng={mapReportCoords.lng}
          onBack={() => {
            setSubView(null);
            setMapReportCoords({});
          }}
          onReportCreated={refreshAppData}
        />
      );
    }

    if (subView === 'schedule') {
      return (
        <CollectionScheduleScreen
          municipalities={municipalities}
          schedules={schedules}
          defaultMunicipalityId={user.municipality_id}
          onBack={() => setSubView(null)}
        />
      );
    }

    if (subView === 'events') {
      return (
        <CleanupEventsScreen
          events={events}
          onBack={() => setSubView(null)}
          onEventsUpdated={refreshAppData}
        />
      );
    }

    switch (activeTab) {
      case 'home':
        return (
          <HomeScreen
            user={user}
            municipalities={municipalities}
            impact={impact}
            recentReports={reports}
            upcomingCollections={schedules}
            announcements={announcements}
            onNavigateTab={navigateTab}
            onNavigateSub={navigateSub}
            onDataUpdated={refreshAppData}
          />
        );
      case 'map':
        return (
          <GarbageMapScreen
            municipalities={municipalities}
            reports={reports}
            onReportAtLocation={(lat, lng) => {
              setMapReportCoords({ lat, lng });
              setSubView('report');
            }}
          />
        );
      case 'chat':
        return <EcoBotScreen onClose={() => navigateTab('home')} />;
      case 'notifications':
        return <NotificationsScreen notifications={notifications} onRefresh={refreshAppData} />;
      case 'profile':
        return (
          <ProfileScreen
            user={user}
            municipalities={municipalities}
            onNavigateTab={navigateTab}
            onNavigateSub={navigateSub}
            onProfileUpdated={(u) => setUser(u)}
            onOpenAdminPortal={handleOpenAdminPortal}
            onLogout={handleLogout}
          />
        );
    }
  };

  return (
    <APIProvider apiKey={mapsApiKey} libraries={['places', 'marker']} language="en" region="PH">
      {quotaBanner}
      <div className="min-h-screen bg-[#F0FDF4] flex">
        {/* Desktop Left Navigation Rail (prevents mobile-only desert island on 1440px) */}
        <aside className="hidden md:flex w-64 bg-white border-r border-emerald-950/10 flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div>
          <div className="p-5 flex items-center gap-3 border-b border-emerald-950/10">
            <EcoLogo size={40} />
            <div>
              <p className="font-display font-bold text-base text-[#064E3B] leading-tight">EcoHub Mindoro</p>
              <p className="text-[11px] text-[#64748B]">Cleaner &amp; Greener Mindoro</p>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {bottomNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = !subView && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors min-h-[44px] ${
                    isActive
                      ? 'bg-[#15803D] text-white'
                      : 'text-[#1F2937] hover:bg-[#DCFCE7]/50'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    <span>{item.id === 'notifications' ? 'Notifications' : item.label}</span>
                  </span>
                  {item.id === 'notifications' && user.stats.unreadNotifications > 0 && (
                    <span
                      className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md ${
                        isActive ? 'bg-white text-[#15803D]' : 'bg-[#DC2626] text-white'
                      }`}
                    >
                      {user.stats.unreadNotifications}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="pt-4 mt-4 border-t border-slate-100 space-y-1">
              <p className="px-3.5 text-[11px] font-semibold text-[#64748B] mb-1">Citizen Services</p>
              <button
                type="button"
                onClick={() => navigateSub('report')}
                className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium min-h-[44px] ${
                  subView === 'report' ? 'bg-[#15803D] text-white' : 'text-[#1F2937] hover:bg-[#DCFCE7]/50'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>Report Garbage</span>
              </button>
              <button
                type="button"
                onClick={() => navigateSub('schedule')}
                className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium min-h-[44px] ${
                  subView === 'schedule' ? 'bg-[#15803D] text-white' : 'text-[#1F2937] hover:bg-[#DCFCE7]/50'
                }`}
              >
                <Calendar className="w-4 h-4" />
                <span>Collection Schedule</span>
              </button>
              <button
                type="button"
                onClick={() => navigateSub('events')}
                className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium min-h-[44px] ${
                  subView === 'events' ? 'bg-[#15803D] text-white' : 'text-[#1F2937] hover:bg-[#DCFCE7]/50'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Clean-Up Events</span>
              </button>
            </div>
          </nav>
        </div>

        <div className="p-4 border-t border-emerald-950/10">
          <button
            type="button"
            onClick={handleOpenAdminPortal}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#064E3B] hover:bg-[#15803D] text-white text-xs font-semibold flex items-center justify-center gap-2 min-h-[44px]"
          >
            <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
            <span>Admin Dashboard</span>
          </button>
        </div>
      </aside>

      {/* Main Content Container */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-4 pb-24 md:pb-8 max-w-6xl mx-auto w-full">
        {renderMainContent()}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (5 Tabs, <= 15% Sticky Cap) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-emerald-950/10 h-16 px-2"
      >
        <div className="grid grid-cols-5 h-full items-center">
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = !subView && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                  isActive ? 'text-[#15803D]' : 'text-[#64748B]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'notifications' && user.stats.unreadNotifications > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                      {user.stats.unreadNotifications}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] mt-1 tracking-tight ${isActive ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
                {isActive && <span className="w-5 h-0.5 rounded-full bg-[#15803D] mt-0.5" />}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Admin Portal Access Modal */}
      {adminGateOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-[#15803D]" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#1F2937]">
                    {!adminClaimed && !hasEnvPasscode ? 'Setup Provincial Admin' : 'Administrator Sign-In'}
                  </h3>
                  <p className="text-xs text-[#64748B]">Access the Web Analytics &amp; Operations Dashboard</p>
                </div>
              </div>
              <button type="button" onClick={() => setAdminGateOpen(false)} className="p-2 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {adminError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626]">{adminError}</div>
            )}

            <form onSubmit={handleAdminAuthSubmit} className="space-y-3">
              {!adminClaimed && !hasEnvPasscode && (
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Admin Display Name</label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                  />
                </div>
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
                className="w-full py-3 rounded-xl bg-[#064E3B] hover:bg-[#15803D] text-white text-sm font-semibold min-h-[46px]"
              >
                {!adminClaimed && !hasEnvPasscode ? 'Claim Admin & Launch Dashboard' : 'Verify & Open Dashboard'}
              </button>
            </form>
          </div>
        </div>
      )}
      </div>
    </APIProvider>
  );
}
