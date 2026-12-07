import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Calendar,
  Download,
  FileText,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Plus,
  Printer,
  Search,
  Smartphone,
  Trash2,
  Users,
  X,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  AdminOverviewData,
  CleanupEvent,
  CollectionSchedule,
  GarbageReport,
  Municipality,
  UserProfile,
} from '../types';
import { EcoLogo } from './EcoLogo';

interface AdminDashboardProps {
  currentUser: UserProfile;
  municipalities: Municipality[];
  onSwitchToMobile: () => void;
  onLogout: () => void;
  onDataChanged: () => void;
}

type AdminSection =
  | 'overview'
  | 'reports'
  | 'schedules'
  | 'events'
  | 'users'
  | 'municipalities'
  | 'notifications'
  | 'ai'
  | 'settings';

interface AdminUserRow {
  id: number;
  full_name: string;
  email: string;
  phone_number: string;
  status: string;
  role_id: number;
  role_name: string;
  role_slug: string;
  municipality_name: string | null;
  barangay_name: string | null;
  created_at: string;
}

interface RoleRow {
  id: number;
  name: string;
  slug: string;
}

const REPORT_STATUSES = ['Pending', 'Under Review', 'Approved', 'In Progress', 'Resolved', 'Rejected'];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  municipalities,
  onSwitchToMobile,
  onLogout,
  onDataChanged,
}) => {
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [reports, setReports] = useState<GarbageReport[]>([]);
  const [schedules, setSchedules] = useState<CollectionSchedule[]>([]);
  const [events, setEvents] = useState<CleanupEvent[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Reports filter & pagination
  const [repSearch, setRepSearch] = useState('');
  const [repStatus, setRepStatus] = useState('all');
  const [repMuni, setRepMuni] = useState('all');
  const [repPage, setRepPage] = useState(1);
  const pageSize = 6;

  // Add Schedule form
  const [schedMuniId, setSchedMuniId] = useState(municipalities[0]?.id || 1);
  const [schedBrgyId, setSchedBrgyId] = useState(municipalities[0]?.barangays[0]?.id || 1);
  const [schedWaste, setSchedWaste] = useState('Biodegradable Waste');
  const [schedPeriod, setSchedPeriod] = useState('This Week');
  const [schedDay, setSchedDay] = useState('Monday');
  const [schedDate, setSchedDate] = useState('2026-12-14');
  const [schedTime, setSchedTime] = useState('06:30 AM - 09:00 AM');
  const [schedTruck, setSchedTruck] = useState('CENRO-04');

  // Add Event form
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState('Coastal Clean-Up');
  const [evDate, setEvDate] = useState('2026-12-22');
  const [evTime, setEvTime] = useState('06:30 AM - 10:00 AM');
  const [evMuniId, setEvMuniId] = useState(municipalities[0]?.id || 1);
  const [evLocation, setEvLocation] = useState('');
  const [evOrganizer, setEvOrganizer] = useState('PG-ENRO Oriental Mindoro');
  const [evDesc, setEvDesc] = useState('');

  // Broadcast form
  const [notifTitle, setNotifTitle] = useState('');
  const [notifType, setNotifType] = useState('Environmental Announcement');
  const [notifMessage, setNotifMessage] = useState('');

  // System settings local preferences
  const [autoAssignCollector, setAutoAssignCollector] = useState(true);
  const [aiGroundingStrict, setAiGroundingStrict] = useState(true);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const loadAllAdminData = async () => {
    setLoading(true);
    try {
      const [ovRes, repRes, schRes, evRes, usrRes] = await Promise.all([
        apiFetch<AdminOverviewData>('/api/admin/overview'),
        apiFetch<{ reports: GarbageReport[] }>('/api/reports'),
        apiFetch<{ schedules: CollectionSchedule[] }>('/api/schedules'),
        apiFetch<{ events: CleanupEvent[] }>('/api/events'),
        apiFetch<{ users: AdminUserRow[]; roles: RoleRow[] }>('/api/admin/users'),
      ]);
      setOverview(ovRes);
      setReports(repRes.reports);
      setSchedules(schRes.schedules);
      setEvents(evRes.events);
      setUsers(usrRes.users);
      setRoles(usrRes.roles);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllAdminData();
  }, []);

  const collectors = useMemo(() => users.filter((u) => u.role_slug === 'garbage_collector'), [users]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (repStatus !== 'all' && r.status !== repStatus) return false;
      if (repMuni !== 'all' && String(r.municipality_id) !== repMuni) return false;
      if (repSearch.trim()) {
        const q = repSearch.toLowerCase();
        const match =
          r.tracking_code.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.municipality_name.toLowerCase().includes(q) ||
          r.barangay_name.toLowerCase().includes(q) ||
          r.reporter_name.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [reports, repStatus, repMuni, repSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredReports.length / pageSize));
  const pagedReports = filteredReports.slice((repPage - 1) * pageSize, repPage * pageSize);

  const handleUpdateReport = async (reportId: number, status: string, assignedCollectorId?: number | null) => {
    await apiFetch(`/api/reports/${reportId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, assignedCollectorId }),
    });
    showToast('Report status updated and reporter notified.');
    await loadAllAdminData();
    onDataChanged();
  };

  const handleDeleteReport = async (reportId: number) => {
    await apiFetch(`/api/reports/${reportId}`, { method: 'DELETE' });
    showToast('Report removed.');
    await loadAllAdminData();
    onDataChanged();
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/schedules', {
      method: 'POST',
      body: JSON.stringify({
        municipalityId: schedMuniId,
        barangayId: schedBrgyId,
        wasteType: schedWaste,
        schedulePeriod: schedPeriod,
        collectionDay: schedDay,
        collectionDate: schedDate,
        collectionTime: schedTime,
        truckUnit: schedTruck,
      }),
    });
    showToast('Collection schedule added.');
    await loadAllAdminData();
    onDataChanged();
  };

  const handleDeleteSchedule = async (id: number) => {
    await apiFetch(`/api/schedules/${id}`, { method: 'DELETE' });
    showToast('Collection schedule deleted.');
    await loadAllAdminData();
    onDataChanged();
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        title: evTitle,
        category: evCategory,
        description: evDesc,
        eventDate: evDate,
        eventTime: evTime,
        location: evLocation,
        municipalityId: evMuniId,
        organizer: evOrganizer,
      }),
    });
    setEvTitle('');
    setEvLocation('');
    setEvDesc('');
    showToast('Clean-up event published.');
    await loadAllAdminData();
    onDataChanged();
  };

  const handleDeleteEvent = async (id: number) => {
    await apiFetch(`/api/events/${id}`, { method: 'DELETE' });
    showToast('Event deleted.');
    await loadAllAdminData();
    onDataChanged();
  };

  const handleUpdateUser = async (userId: number, roleId: number, status: string) => {
    await apiFetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ roleId, status }),
    });
    showToast('User permissions updated.');
    await loadAllAdminData();
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ sentCount: number }>('/api/notifications/broadcast', {
      method: 'POST',
      body: JSON.stringify({ title: notifTitle, type: notifType, message: notifMessage }),
    });
    setNotifTitle('');
    setNotifMessage('');
    showToast(`Notification sent to ${res.sentCount} active community accounts.`);
    onDataChanged();
  };

  const exportCsvExcel = () => {
    const headers = ['Tracking Code', 'Municipality', 'Barangay', 'Category', 'Status', 'Reporter', 'Collector', 'Latitude', 'Longitude', 'Created At'];
    const rows = filteredReports.map((r) => [
      r.tracking_code,
      r.municipality_name,
      r.barangay_name,
      r.category,
      r.status,
      r.reporter_name,
      r.collector_name || 'Unassigned',
      String(r.lat),
      String(r.lng),
      r.created_at,
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ecohub-mindoro-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Excel-compatible CSV exported.');
  };

  const navItems: Array<{ id: AdminSection; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'reports', label: 'Garbage Reports', icon: FileText },
    { id: 'schedules', label: 'Collection Schedules', icon: Calendar },
    { id: 'events', label: 'Clean-Up Events', icon: BarChart3 },
    { id: 'users', label: 'Users & Collectors', icon: Users },
    { id: 'municipalities', label: 'Municipalities (15)', icon: MapPin },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'ai', label: 'AI Monitor', icon: Bot },
    { id: 'settings', label: 'System Settings', icon: Printer },
  ];

  const selectedSchedMuni = municipalities.find((m) => m.id === schedMuniId);
  const maxMuniCount = Math.max(1, ...(overview?.reportsByMunicipality.map((m) => m.count) || [1]));

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 bg-[#064E3B] text-white flex-col justify-between shrink-0 no-print">
        <div>
          <div className="p-5 flex items-center gap-3 border-b border-white/10">
            <EcoLogo size={38} />
            <div>
              <p className="font-display font-bold text-sm leading-tight">EcoHub Mindoro</p>
              <p className="text-[11px] text-emerald-200/80">Provincial Admin</p>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-xs font-medium transition-colors min-h-[42px] ${
                    active ? 'bg-[#15803D] text-white' : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={onSwitchToMobile}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-2 min-h-[42px]"
          >
            <Smartphone className="w-4 h-4 text-[#22C55E]" />
            <span>Open Citizen App</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full px-3.5 py-2 rounded-xl text-xs text-red-200 hover:bg-red-500/20 flex items-center gap-2 min-h-[40px]"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/50 flex">
          <div className="w-64 bg-[#064E3B] text-white h-full p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <span className="font-display font-bold text-sm">Admin Console</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="mt-3 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-xs font-medium ${
                        section === item.id ? 'bg-[#15803D] text-white' : 'text-emerald-100/80'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={onSwitchToMobile}
              className="w-full py-2.5 px-3 rounded-xl bg-white/10 text-xs font-semibold flex items-center gap-2"
            >
              <Smartphone className="w-4 h-4 text-[#22C55E]" />
              <span>Citizen App</span>
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-[#1F2937]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-xs sm:text-sm text-[#64748B] truncate">
              EcoHub Mindoro <span className="mx-1">/</span> Admin Console <span className="mx-1">/</span>{' '}
              <span className="font-semibold text-[#1F2937]">
                {navItems.find((n) => n.id === section)?.label}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={exportCsvExcel}
              className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#1F2937] inline-flex items-center gap-1.5 min-h-[40px] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#15803D]" />
              <span>Export Excel CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-lg bg-[#15803D] hover:bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px] whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print PDF</span>
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {toast && (
            <div className="p-3.5 rounded-xl bg-[#DCFCE7] border border-emerald-300 text-xs font-medium text-[#064E3B] flex items-center gap-2 no-print">
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
              <span>{toast}</span>
            </div>
          )}

          {loading && !overview ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-[#64748B]">
              Loading provincial analytics...
            </div>
          ) : (
            <>
              {/* OVERVIEW */}
              {section === 'overview' && overview && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-[#1F2937]">Provincial Overview</h1>
                      <p className="text-xs text-[#64748B]">
                        Signed in as {currentUser.full_name} · Live Oriental Mindoro database metrics
                      </p>
                    </div>
                  </div>

                  {/* KPI Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                    {[
                      { label: 'Registered Users', value: overview.kpis.totalUsers },
                      { label: 'Total Reports', value: overview.kpis.totalReports },
                      { label: 'Resolved Reports', value: overview.kpis.resolvedReports },
                      { label: 'Pending Review', value: overview.kpis.pendingReports },
                      { label: 'Cleaned Areas', value: overview.kpis.cleanedAreas },
                      { label: 'Clean-Up Events', value: overview.kpis.totalEvents },
                      { label: 'AI Queries', value: overview.kpis.aiTotalMessages },
                    ].map((kpi) => (
                      <div key={kpi.label} className="bg-white rounded-2xl border border-slate-200 p-4">
                        <p className="font-mono text-2xl font-bold text-[#1F2937] tabular-nums">{kpi.value}</p>
                        <p className="text-[11px] text-[#64748B] mt-1">{kpi.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Charts */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5">
                      <h2 className="font-display text-base font-bold text-[#1F2937] mb-4">
                        Reports by Municipality
                      </h2>
                      <div className="space-y-2.5">
                        {overview.reportsByMunicipality.map((row) => (
                          <div key={row.name} className="grid grid-cols-12 items-center gap-3 text-xs">
                            <span className="col-span-4 text-[#1F2937] font-medium truncate">{row.name}</span>
                            <div className="col-span-7 h-5 bg-slate-100 rounded-md overflow-hidden">
                              <div
                                className="h-full bg-[#15803D] rounded-md transition-all"
                                style={{ width: `${Math.max(4, (row.count / maxMuniCount) * 100)}%` }}
                              />
                            </div>
                            <span className="col-span-1 font-mono text-right font-semibold tabular-nums text-[#1F2937]">
                              {row.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#1F2937] mb-3">Reports by Category</h2>
                        <div className="space-y-2">
                          {overview.reportsByCategory.map((c) => (
                            <div key={c.category} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100">
                              <span className="text-[#1F2937]">{c.category}</span>
                              <span className="font-mono font-semibold text-[#15803D] tabular-nums">{c.count}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <h3 className="font-display text-sm font-bold text-[#1F2937] mb-2">Recent Audit Activity</h3>
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                          {overview.auditLogs.slice(0, 6).map((log) => (
                            <div key={log.id} className="text-[11px] text-[#64748B]">
                              <span className="font-semibold text-[#1F2937]">{log.actor_name || 'System'}</span> · {log.details}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* GARBAGE REPORTS MANAGEMENT */}
              {section === 'reports' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h1 className="font-display text-xl font-bold text-[#1F2937]">Manage Garbage Reports</h1>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={repSearch}
                          onChange={(e) => {
                            setRepSearch(e.target.value);
                            setRepPage(1);
                          }}
                          placeholder="Search tracking code, barangay..."
                          className="pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-xs min-h-[38px]"
                        />
                      </div>
                      <select
                        value={repMuni}
                        onChange={(e) => {
                          setRepMuni(e.target.value);
                          setRepPage(1);
                        }}
                        className="px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white min-h-[38px]"
                      >
                        <option value="all">All LGUs</option>
                        {municipalities.map((m) => (
                          <option key={m.id} value={String(m.id)}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={repStatus}
                        onChange={(e) => {
                          setRepStatus(e.target.value);
                          setRepPage(1);
                        }}
                        className="px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white min-h-[38px]"
                      >
                        <option value="all">All Statuses</option>
                        {REPORT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[#64748B]">
                          <th className="py-2.5 px-2 font-semibold">Tracking</th>
                          <th className="py-2.5 px-2 font-semibold">Location</th>
                          <th className="py-2.5 px-2 font-semibold">Category</th>
                          <th className="py-2.5 px-2 font-semibold">Reporter</th>
                          <th className="py-2.5 px-2 font-semibold">Assigned Collector</th>
                          <th className="py-2.5 px-2 font-semibold">Status</th>
                          <th className="py-2.5 px-2 font-semibold text-right no-print">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedReports.map((rep) => (
                          <tr key={rep.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-2 font-mono font-semibold text-[#1F2937]">{rep.tracking_code}</td>
                            <td className="py-2.5 px-2">
                              {rep.barangay_name}, {rep.municipality_name}
                            </td>
                            <td className="py-2.5 px-2">{rep.category}</td>
                            <td className="py-2.5 px-2">{rep.reporter_name}</td>
                            <td className="py-2.5 px-2">
                              <select
                                value={rep.assigned_collector_id || ''}
                                onChange={(e) =>
                                  handleUpdateReport(
                                    rep.id,
                                    rep.status,
                                    e.target.value ? Number(e.target.value) : null
                                  )
                                }
                                className="px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                              >
                                <option value="">Unassigned</option>
                                {collectors.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.full_name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 px-2">
                              <select
                                value={rep.status}
                                onChange={(e) =>
                                  handleUpdateReport(rep.id, e.target.value, rep.assigned_collector_id || null)
                                }
                                className="px-2 py-1 rounded border border-slate-200 bg-white text-xs font-semibold text-[#064E3B]"
                              >
                                {REPORT_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 px-2 text-right no-print">
                              <button
                                type="button"
                                onClick={() => handleDeleteReport(rep.id)}
                                className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded"
                                aria-label="Delete report"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  <div className="flex items-center justify-between pt-2 text-xs text-[#64748B]">
                    <span>
                      Showing {pagedReports.length} of {filteredReports.length} reports
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={repPage <= 1}
                        onClick={() => setRepPage((p) => p - 1)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <span className="font-mono tabular-nums">
                        {repPage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={repPage >= totalPages}
                        onClick={() => setRepPage((p) => p + 1)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* COLLECTION SCHEDULES */}
              {section === 'schedules' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form onSubmit={handleAddSchedule} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit">
                    <h2 className="font-display text-base font-bold text-[#1F2937]">Add Collection Schedule</h2>
                    <div>
                      <label className="block text-xs font-medium mb-1">Municipality</label>
                      <select
                        value={schedMuniId}
                        onChange={(e) => {
                          const id = Number(e.target.value);
                          setSchedMuniId(id);
                          const m = municipalities.find((x) => x.id === id);
                          if (m?.barangays[0]) setSchedBrgyId(m.barangays[0].id);
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                      >
                        {municipalities.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Barangay</label>
                      <select
                        value={schedBrgyId}
                        onChange={(e) => setSchedBrgyId(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                      >
                        {(selectedSchedMuni?.barangays || []).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium mb-1">Period</label>
                        <select
                          value={schedPeriod}
                          onChange={(e) => setSchedPeriod(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                        >
                          <option>This Week</option>
                          <option>Next Week</option>
                          <option>Daily Collection</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Day</label>
                        <input
                          type="text"
                          value={schedDay}
                          onChange={(e) => setSchedDay(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Waste Type</label>
                      <input
                        type="text"
                        required
                        value={schedWaste}
                        onChange={(e) => setSchedWaste(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium mb-1">Date</label>
                        <input
                          type="date"
                          value={schedDate}
                          onChange={(e) => setSchedDate(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Truck Unit</label>
                        <input
                          type="text"
                          value={schedTruck}
                          onChange={(e) => setSchedTruck(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Time Window</label>
                      <input
                        type="text"
                        value={schedTime}
                        onChange={(e) => setSchedTime(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 min-h-[42px]"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Save Schedule</span>
                    </button>
                  </form>

                  <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
                    <h2 className="font-display text-base font-bold text-[#1F2937] mb-3">
                      Active Collection Routes ({schedules.length})
                    </h2>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[#64748B]">
                          <th className="py-2 px-2">LGU / Barangay</th>
                          <th className="py-2 px-2">Waste Type</th>
                          <th className="py-2 px-2">Period</th>
                          <th className="py-2 px-2">Date &amp; Time</th>
                          <th className="py-2 px-2 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {schedules.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 px-2 font-medium">
                              {s.municipality_name} · {s.barangay_name}
                            </td>
                            <td className="py-2.5 px-2">{s.waste_type}</td>
                            <td className="py-2.5 px-2">{s.schedule_period}</td>
                            <td className="py-2.5 px-2 font-mono tabular-nums">
                              {s.collection_date} · {s.collection_time}
                            </td>
                            <td className="py-2.5 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteSchedule(s.id)}
                                className="p-1 text-[#DC2626] hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* CLEAN-UP EVENTS */}
              {section === 'events' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form onSubmit={handleAddEvent} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 h-fit">
                    <h2 className="font-display text-base font-bold text-[#1F2937]">Create Clean-Up Event</h2>
                    <input
                      type="text"
                      required
                      placeholder="Event Title"
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={evCategory}
                        onChange={(e) => setEvCategory(e.target.value)}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                      >
                        <option>Coastal Clean-Up</option>
                        <option>Tree Planting</option>
                        <option>Community Clean-Up Drive</option>
                        <option>Environmental Awareness</option>
                      </select>
                      <select
                        value={evMuniId}
                        onChange={(e) => setEvMuniId(Number(e.target.value))}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                      >
                        {municipalities.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={evDate}
                        onChange={(e) => setEvDate(e.target.value)}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                      />
                      <input
                        type="text"
                        value={evTime}
                        onChange={(e) => setEvTime(e.target.value)}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Location (e.g., Sabang Cove)"
                      value={evLocation}
                      onChange={(e) => setEvLocation(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Organizer"
                      value={evOrganizer}
                      onChange={(e) => setEvOrganizer(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                    <textarea
                      rows={3}
                      required
                      placeholder="Description..."
                      value={evDesc}
                      onChange={(e) => setEvDesc(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold min-h-[42px]"
                    >
                      Publish Event
                    </button>
                  </form>

                  <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <h2 className="font-display text-base font-bold text-[#1F2937]">
                      Scheduled Clean-Up Drives ({events.length})
                    </h2>
                    <div className="divide-y divide-slate-100">
                      {events.map((ev) => (
                        <div key={ev.id} className="py-3 flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs font-semibold text-[#15803D]">
                              {ev.category} · {ev.municipality_name}
                            </p>
                            <p className="text-sm font-bold text-[#1F2937]">{ev.title}</p>
                            <p className="text-xs text-[#64748B]">
                              {ev.event_date} · {ev.event_time} · {ev.participants_count}/{ev.max_participants} volunteers
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="p-2 text-[#DC2626] hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* USERS & COLLECTORS */}
              {section === 'users' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
                  <h1 className="font-display text-xl font-bold text-[#1F2937] mb-4">
                    Users, Staff &amp; Garbage Collectors ({users.length})
                  </h1>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[#64748B]">
                        <th className="py-2.5 px-2">Name</th>
                        <th className="py-2.5 px-2">Email</th>
                        <th className="py-2.5 px-2">Municipality</th>
                        <th className="py-2.5 px-2">Role</th>
                        <th className="py-2.5 px-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-2.5 px-2 font-semibold text-[#1F2937]">{u.full_name}</td>
                          <td className="py-2.5 px-2 text-[#64748B]">{u.email}</td>
                          <td className="py-2.5 px-2">{u.municipality_name || 'Provincial'}</td>
                          <td className="py-2.5 px-2">
                            <select
                              value={u.role_id}
                              onChange={(e) => handleUpdateUser(u.id, Number(e.target.value), u.status)}
                              className="px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                            >
                              {roles.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-2">
                            <select
                              value={u.status}
                              onChange={(e) => handleUpdateUser(u.id, u.role_id, e.target.value)}
                              className="px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                            >
                              <option value="Active">Active</option>
                              <option value="Suspended">Suspended</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* MUNICIPALITIES & BARANGAYS */}
              {section === 'municipalities' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h1 className="font-display text-xl font-bold text-[#1F2937]">
                    Oriental Mindoro Municipalities &amp; Barangays ({municipalities.length})
                  </h1>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {municipalities.map((m) => (
                      <div key={m.id} className="p-4 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <h2 className="font-display font-bold text-sm text-[#1F2937]">{m.name}</h2>
                          <span className="font-mono text-[11px] text-[#64748B]">ZIP {m.zip_code}</span>
                        </div>
                        <p className="text-[11px] text-[#15803D] font-medium">
                          {m.type} · {m.lat.toFixed(3)}°N, {m.lng.toFixed(3)}°E
                        </p>
                        <p className="text-xs text-[#64748B]">
                          Barangays: {m.barangays.map((b) => b.name).join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* NOTIFICATIONS BROADCAST */}
              {section === 'notifications' && (
                <form onSubmit={handleBroadcast} className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl space-y-4">
                  <h1 className="font-display text-xl font-bold text-[#1F2937]">Broadcast Community Notification</h1>
                  <p className="text-xs text-[#64748B]">
                    Send environmental alerts, collection advisories, or typhoon waste reminders to all active users.
                  </p>
                  <div>
                    <label className="block text-xs font-medium mb-1">Notification Type</label>
                    <select
                      value={notifType}
                      onChange={(e) => setNotifType(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white"
                    >
                      <option>Environmental Announcement</option>
                      <option>Collection Reminder</option>
                      <option>Upcoming Event</option>
                      <option>AI Assistant Update</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Title</label>
                    <input
                      type="text"
                      required
                      value={notifTitle}
                      onChange={(e) => setNotifTitle(e.target.value)}
                      placeholder="E.g., Typhoon Waste Collection Advisory"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Message</label>
                    <textarea
                      rows={3}
                      required
                      value={notifMessage}
                      onChange={(e) => setNotifMessage(e.target.value)}
                      placeholder="Write clear instructions for residents..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold min-h-[44px]"
                  >
                    Send Broadcast
                  </button>
                </form>
              )}

              {/* AI ASSISTANT MONITORING */}
              {section === 'ai' && overview && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-xl font-bold text-[#1F2937]">EcoBot AI Assistant Monitoring</h1>
                      <p className="text-xs text-[#64748B]">
                        Conversations: <span className="font-mono font-bold">{overview.kpis.aiConversations}</span> · User Prompts:{' '}
                        <span className="font-mono font-bold">{overview.kpis.aiTotalMessages}</span>
                      </p>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {overview.recentAiQueries.length === 0 ? (
                      <p className="text-xs text-[#64748B] py-6 text-center">No user AI queries recorded yet.</p>
                    ) : (
                      overview.recentAiQueries.map((q) => (
                        <div key={q.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                          <div>
                            <p className="font-semibold text-[#1F2937]">
                              {q.user_name} · {q.municipality_name || 'Oriental Mindoro'}
                            </p>
                            <p className="text-[#64748B] mt-0.5">{q.content}</p>
                          </div>
                          <span className="font-mono text-[11px] text-[#64748B] shrink-0">{q.created_at}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* SYSTEM SETTINGS & EXPORTS */}
              {section === 'settings' && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl space-y-5">
                  <h1 className="font-display text-xl font-bold text-[#1F2937]">System Settings &amp; Report Generation</h1>
                  <div className="space-y-3 text-sm">
                    <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200">
                      <div>
                        <p className="font-semibold text-[#1F2937]">Strict Grounding for EcoBot AI</p>
                        <p className="text-xs text-[#64748B]">
                          Enforce verified SQLite schedule &amp; report grounding on every EcoBot reply.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={aiGroundingStrict}
                        onChange={(e) => setAiGroundingStrict(e.target.checked)}
                        className="w-4 h-4 text-[#15803D]"
                      />
                    </label>
                    <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200">
                      <div>
                        <p className="font-semibold text-[#1F2937]">Collector Auto-Notification</p>
                        <p className="text-xs text-[#64748B]">
                          Alert residents automatically when report status or assigned collector changes.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={autoAssignCollector}
                        onChange={(e) => setAutoAssignCollector(e.target.checked)}
                        className="w-4 h-4 text-[#15803D]"
                      />
                    </label>
                  </div>

                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={exportCsvExcel}
                      className="px-4 py-2.5 rounded-xl bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-2 min-h-[44px]"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Excel-Compatible CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 text-[#1F2937] text-xs font-semibold inline-flex items-center gap-2 min-h-[44px]"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Generate Printable PDF Report</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
