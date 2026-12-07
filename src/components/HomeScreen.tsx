import React, { useState } from 'react';
import {
  Bell,
  Camera,
  Calendar,
  Bot,
  Truck,
  Users,
  MapPin,
  ArrowRight,
  CheckCircle2,
  Clock,
  Megaphone,
  X,
  Leaf,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  CollectionSchedule,
  EnvironmentalActivity,
  GarbageReport,
  MobileTab,
  Municipality,
  SubView,
  UserProfile,
} from '../types';

interface HomeScreenProps {
  user: UserProfile;
  municipalities: Municipality[];
  impact: { totalReports: number; cleanedAreas: number; communityMembers: number };
  recentReports: GarbageReport[];
  upcomingCollections: CollectionSchedule[];
  announcements: EnvironmentalActivity[];
  onNavigateTab: (tab: MobileTab) => void;
  onNavigateSub: (sub: SubView) => void;
  onDataUpdated: () => void;
}

const STATUS_TEXT_COLOR: Record<string, string> = {
  Pending: 'text-amber-700',
  'Under Review': 'text-sky-700',
  Approved: 'text-indigo-700',
  'In Progress': 'text-blue-700',
  Resolved: 'text-[#15803D]',
  Rejected: 'text-[#DC2626]',
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  municipalities,
  impact,
  recentReports,
  upcomingCollections,
  announcements,
  onNavigateTab,
  onNavigateSub,
  onDataUpdated,
}) => {
  const [pickupOpen, setPickupOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<GarbageReport | null>(null);

  // Request Pickup form state
  const [pickupMuniId, setPickupMuniId] = useState<number>(user.municipality_id || municipalities[0]?.id || 1);
  const [pickupBrgyId, setPickupBrgyId] = useState<number>(
    user.barangay_id || municipalities.find((m) => m.id === (user.municipality_id || 1))?.barangays[0]?.id || 1
  );
  const [pickupAddress, setPickupAddress] = useState(user.address || '');
  const [pickupWasteType, setPickupWasteType] = useState('Recyclables & Plastics (Bulk)');
  const [pickupDate, setPickupDate] = useState('2026-12-10');
  const [pickupNotes, setPickupNotes] = useState('');
  const [pickupLoading, setPickupLoading] = useState(false);
  const [pickupSuccess, setPickupSuccess] = useState<string | null>(null);
  const [pickupError, setPickupError] = useState<string | null>(null);

  const firstName = user.full_name.split(' ')[0] || 'Friend';
  const pickupMuni = municipalities.find((m) => m.id === pickupMuniId);
  const pickupBarangays = pickupMuni?.barangays || [];

  const handlePickupMuniChange = (id: number) => {
    setPickupMuniId(id);
    const found = municipalities.find((m) => m.id === id);
    if (found?.barangays[0]) {
      setPickupBrgyId(found.barangays[0].id);
    }
  };

  const handleSubmitPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    setPickupError(null);
    setPickupLoading(true);
    try {
      await apiFetch('/api/pickups', {
        method: 'POST',
        body: JSON.stringify({
          municipalityId: pickupMuniId,
          barangayId: pickupBrgyId,
          address: pickupAddress,
          wasteType: pickupWasteType,
          preferredDate: pickupDate,
          notes: pickupNotes,
        }),
      });
      setPickupSuccess('Pickup request submitted! Local collection dispatch has been notified.');
      setPickupNotes('');
      onDataUpdated();
      setTimeout(() => {
        setPickupOpen(false);
        setPickupSuccess(null);
      }, 1500);
    } catch (err: unknown) {
      setPickupError(err instanceof Error ? err.message : 'Unable to submit pickup request.');
    } finally {
      setPickupLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Mobile & Tablet Header */}
      <header className="flex items-center justify-between gap-4 pt-1">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F2937] tracking-tight">
            Hello, {firstName}!
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Let&apos;s keep Mindoro clean! · {user.municipality_name || 'Oriental Mindoro'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('notifications')}
            aria-label="Notifications"
            className="relative min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-emerald-950/10 flex items-center justify-center text-[#1F2937] hover:bg-[#DCFCE7]/50 transition-colors"
          >
            <Bell className="w-5 h-5" />
            {user.stats.unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#DC2626] text-white text-[11px] font-mono font-semibold flex items-center justify-center">
                {user.stats.unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('profile')}
            aria-label="Open profile"
            className="min-w-[44px] min-h-[44px] rounded-2xl overflow-hidden border-2 border-[#15803D]/30 bg-[#DCFCE7] flex items-center justify-center"
          >
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                referrerPolicy="no-referrer"
                className="w-11 h-11 object-cover"
              />
            ) : (
              <span className="font-display font-bold text-sm text-[#064E3B]">{firstName[0]}</span>
            )}
          </button>
        </div>
      </header>

      {/* Hero Banner */}
      <section className="relative rounded-3xl overflow-hidden bg-[#064E3B] text-white min-h-[210px] sm:min-h-[240px] flex items-end shadow-sm">
        <img
          src="/src/assets/images/hero_mindoro_clean_1796635565556.jpg"
          alt="Clean Oriental Mindoro bay and lush mountain ridges"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#064E3B] via-[#064E3B]/65 to-[#064E3B]/20" />
        <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-lg">
            <p className="text-xs font-medium text-[#DCFCE7] mb-1.5">
              Oriental Mindoro Environmental Hub
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight text-white [text-wrap:balance]">
              Clean Mindoro, Brighter Tomorrow
            </h2>
            <p className="mt-2 text-sm text-emerald-50/90 max-w-md">
              Spot uncollected waste or illegal dumping? Snap a photo and pin it for rapid municipal response.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSub('report')}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#22C55E] hover:bg-[#15803D] text-[#064E3B] hover:text-white font-semibold text-sm transition-colors min-h-[48px] whitespace-nowrap"
          >
            <Camera className="w-4 h-4" />
            <span>Report Garbage</span>
          </button>
        </div>
      </section>

      {/* Quick Actions */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#1F2937]">Quick Actions</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => onNavigateSub('report')}
            className="flex flex-col items-start gap-2.5 p-4 rounded-2xl bg-white border border-emerald-950/10 hover:border-[#15803D]/40 hover:bg-[#DCFCE7]/30 transition-colors text-left min-h-[104px]"
          >
            <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#1F2937]">Report Garbage</p>
              <p className="text-xs text-[#64748B] mt-0.5">Photo & GPS pin</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPickupOpen(true)}
            className="flex flex-col items-start gap-2.5 p-4 rounded-2xl bg-white border border-emerald-950/10 hover:border-[#15803D]/40 hover:bg-[#DCFCE7]/30 transition-colors text-left min-h-[104px]"
          >
            <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#1F2937]">Request Pickup</p>
              <p className="text-xs text-[#64748B] mt-0.5">Bulk or garden haul</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSub('schedule')}
            className="flex flex-col items-start gap-2.5 p-4 rounded-2xl bg-white border border-emerald-950/10 hover:border-[#15803D]/40 hover:bg-[#DCFCE7]/30 transition-colors text-left min-h-[104px]"
          >
            <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#1F2937]">View Schedule</p>
              <p className="text-xs text-[#64748B] mt-0.5">15 LGUs covered</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSub('events')}
            className="flex flex-col items-start gap-2.5 p-4 rounded-2xl bg-white border border-emerald-950/10 hover:border-[#15803D]/40 hover:bg-[#DCFCE7]/30 transition-colors text-left min-h-[104px]"
          >
            <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#1F2937]">Clean-Up Events</p>
              <p className="text-xs text-[#64748B] mt-0.5">Coastal & tree drives</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('chat')}
            className="col-span-2 sm:col-span-1 flex flex-col items-start gap-2.5 p-4 rounded-2xl bg-[#064E3B] text-white hover:bg-[#15803D] transition-colors text-left min-h-[104px]"
          >
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Bot className="w-5 h-5 text-[#22C55E]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">AI Assistant</p>
              <p className="text-xs text-emerald-100/85 mt-0.5">Ask EcoBot now</p>
            </div>
          </button>
        </div>
      </section>

      {/* Community Impact */}
      <section className="rounded-3xl bg-white border border-emerald-950/10 p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#1F2937]">Community Impact</h3>
          <span className="text-xs text-[#64748B]">Province-wide live records</span>
        </div>
        <div className="grid grid-cols-3 divide-x divide-slate-100">
          <div className="pr-3 sm:pr-6">
            <p className="font-mono text-2xl sm:text-3xl font-bold text-[#15803D] tabular-nums">
              {impact.totalReports}
            </p>
            <p className="text-xs sm:text-sm text-[#64748B] mt-1">Total Garbage Reports</p>
          </div>
          <div className="px-3 sm:px-6">
            <p className="font-mono text-2xl sm:text-3xl font-bold text-[#064E3B] tabular-nums">
              {impact.cleanedAreas}
            </p>
            <p className="text-xs sm:text-sm text-[#64748B] mt-1">Cleaned Areas</p>
          </div>
          <div className="pl-3 sm:pl-6">
            <p className="font-mono text-2xl sm:text-3xl font-bold text-[#1F2937] tabular-nums">
              {impact.communityMembers}
            </p>
            <p className="text-xs sm:text-sm text-[#64748B] mt-1">Community Members</p>
          </div>
        </div>
      </section>

      {/* Multi-column Feed: Upcoming Collection + Recent Reports + Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Reports */}
        <section className="lg:col-span-7 bg-white rounded-3xl border border-emerald-950/10 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base sm:text-lg font-bold text-[#1F2937]">Recent Reports</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('map')}
              className="text-xs font-semibold text-[#15803D] hover:underline inline-flex items-center gap-1 min-h-[36px]"
            >
              <span>View on Map</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {recentReports.slice(0, 4).map((rep) => (
              <button
                key={rep.id}
                type="button"
                onClick={() => setSelectedReport(rep)}
                className="w-full py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-4 text-left hover:bg-[#F0FDF4]/60 -mx-2 px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#1F2937] truncate">{rep.category}</p>
                  <p className="text-xs text-[#64748B] mt-0.5 truncate">
                    {rep.municipality_name} · {rep.barangay_name} · {rep.tracking_code}
                  </p>
                  <p className="text-xs text-[#64748B] mt-1 line-clamp-1">{rep.description}</p>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                    STATUS_TEXT_COLOR[rep.status] || 'text-[#64748B]'
                  }`}
                >
                  {rep.status}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Right column: Upcoming Collection & Environmental Announcements */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white rounded-3xl border border-emerald-950/10 p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#1F2937]">Upcoming Collection</h3>
              <button
                type="button"
                onClick={() => onNavigateSub('schedule')}
                className="text-xs font-semibold text-[#15803D] hover:underline min-h-[36px]"
              >
                Full Schedule
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {upcomingCollections.slice(0, 3).map((item) => (
                <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1F2937] truncate">{item.waste_type}</p>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {item.municipality_name} · {item.barangay_name}
                    </p>
                    <p className="text-xs text-[#15803D] font-medium mt-1 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        {item.collection_date} · {item.collection_time}
                      </span>
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#064E3B] shrink-0">{item.status}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white rounded-3xl border border-emerald-950/10 p-5 sm:p-6">
            <div className="flex items-center gap-2 mb-4">
              <Megaphone className="w-4 h-4 text-[#15803D]" />
              <h3 className="font-display text-base sm:text-lg font-bold text-[#1F2937]">
                Environmental Announcements
              </h3>
            </div>
            <div className="divide-y divide-slate-100">
              {announcements.slice(0, 3).map((ann) => (
                <div key={ann.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-xs text-[#15803D] font-medium">
                    {ann.type} · {ann.municipality_name || 'Province-wide'}
                  </p>
                  <p className="text-sm font-semibold text-[#1F2937] mt-0.5">{ann.title}</p>
                  <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{ann.summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Report Detail Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full p-6 max-h-[88vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-xs font-mono text-[#64748B]">{selectedReport.tracking_code}</p>
                <h3 className="font-display text-lg font-bold text-[#1F2937]">{selectedReport.category}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="p-2 rounded-xl text-[#64748B] hover:bg-slate-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {selectedReport.image_url && (
              <img
                src={selectedReport.image_url}
                alt={selectedReport.category}
                referrerPolicy="no-referrer"
                className="w-full h-48 object-cover rounded-2xl mb-4"
              />
            )}
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-[#64748B]">Status</span>
                <span className={`font-semibold ${STATUS_TEXT_COLOR[selectedReport.status] || 'text-[#1F2937]'}`}>
                  {selectedReport.status}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-[#64748B]">Location</span>
                <span className="font-medium text-[#1F2937] text-right">
                  {selectedReport.barangay_name}, {selectedReport.municipality_name}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-[#64748B]">GPS Coordinates</span>
                <span className="font-mono text-xs text-[#1F2937] tabular-nums">
                  {selectedReport.lat.toFixed(4)}°N, {selectedReport.lng.toFixed(4)}°E
                </span>
              </div>
              <div>
                <p className="text-xs text-[#64748B] mb-1">Description</p>
                <p className="text-sm text-[#1F2937] leading-relaxed">{selectedReport.description}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Request Pickup Modal */}
      {pickupOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] flex items-center justify-center text-[#15803D]">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[#1F2937]">Request Special Pickup</h3>
                  <p className="text-xs text-[#64748B]">Bulky, recyclable, or yard waste collection</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPickupOpen(false)}
                className="p-2 rounded-xl text-[#64748B] hover:bg-slate-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pickupError && (
              <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626]">{pickupError}</div>
            )}
            {pickupSuccess && (
              <div className="mb-3 p-3 rounded-xl bg-[#DCFCE7] text-xs text-[#064E3B] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                <span>{pickupSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSubmitPickup} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Municipality</label>
                  <select
                    value={pickupMuniId}
                    onChange={(e) => handlePickupMuniChange(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white min-h-[44px]"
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
                    value={pickupBrgyId}
                    onChange={(e) => setPickupBrgyId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white min-h-[44px]"
                  >
                    {pickupBarangays.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1">Pickup Address</label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    placeholder="Street / Landmark"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Waste Type</label>
                  <select
                    value={pickupWasteType}
                    onChange={(e) => setPickupWasteType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white min-h-[44px]"
                  >
                    <option>Recyclables & Plastics (Bulk)</option>
                    <option>Bulky Garden Trim & Branches</option>
                    <option>E-Waste & Appliances</option>
                    <option>Biodegradable Compostables</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Preferred Date</label>
                  <input
                    type="date"
                    required
                    value={pickupDate}
                    onChange={(e) => setPickupDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1">Notes for Collector</label>
                <textarea
                  rows={2}
                  value={pickupNotes}
                  onChange={(e) => setPickupNotes(e.target.value)}
                  placeholder="E.g., 3 sacks placed beside the front gate"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={pickupLoading}
                className="w-full py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white text-sm font-semibold min-h-[48px] flex items-center justify-center gap-2"
              >
                <Leaf className="w-4 h-4" />
                <span>{pickupLoading ? 'Submitting...' : 'Confirm Pickup Request'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
