import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Bot,
  Calendar,
  ChevronRight,
  FileText,
  HelpCircle,
  Leaf,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Recycle,
  Settings,
  ShieldCheck,
  X,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { MobileTab, Municipality, SubView, UserBadge, UserProfile } from '../types';

interface ProfileScreenProps {
  user: UserProfile;
  municipalities: Municipality[];
  onNavigateTab: (tab: MobileTab) => void;
  onNavigateSub: (sub: SubView) => void;
  onProfileUpdated: (user: UserProfile) => void;
  onOpenAdminPortal: () => void;
  onLogout: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  user,
  municipalities,
  onNavigateTab,
  onNavigateSub,
  onProfileUpdated,
  onOpenAdminPortal,
  onLogout,
}) => {
  const [badges, setBadges] = useState<UserBadge[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Edit profile form
  const [fullName, setFullName] = useState(user.full_name);
  const [phoneNumber, setPhoneNumber] = useState(user.phone_number);
  const [municipalityId, setMunicipalityId] = useState<number>(user.municipality_id || 1);
  const [barangayId, setBarangayId] = useState<number>(user.barangay_id || 1);
  const [address, setAddress] = useState(user.address);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    apiFetch<{ badges: UserBadge[] }>('/api/badges')
      .then((res) => setBadges(res.badges))
      .catch(() => {});
  }, []);

  const selectedMuni = municipalities.find((m) => m.id === municipalityId);
  const availableBarangays = selectedMuni?.barangays || [];

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, phoneNumber, municipalityId, barangayId, address }),
      });
      onProfileUpdated(res.user);
      setSavedNotice(true);
      setTimeout(() => {
        setSavedNotice(false);
        setSettingsOpen(false);
      }, 1000);
    } finally {
      setSaving(false);
    }
  };

  const menuItems = [
    { label: 'My Reports', desc: 'Track submitted garbage reports', icon: FileText, action: () => onNavigateSub('my-reports') },
    { label: 'My Events', desc: 'Joined clean-ups & drives', icon: Calendar, action: () => onNavigateSub('events') },
    { label: 'Waste Segregation Guide', desc: 'RA 9003 4-bin sorting reference', icon: Recycle, action: () => setGuideOpen(true) },
    { label: 'AI Assistant (EcoBot)', desc: 'Ask environmental questions', icon: Bot, action: () => onNavigateTab('chat') },
    { label: 'Notifications', desc: 'View alerts & collection reminders', icon: Bell, action: () => onNavigateTab('notifications') },
    { label: 'Settings & Edit Profile', desc: 'Update address & barangay', icon: Settings, action: () => setSettingsOpen(true) },
    { label: 'Help & Support', desc: 'Oriental Mindoro ENRO hotlines', icon: HelpCircle, action: () => setHelpOpen(true) },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Profile Header Card */}
      <section className="bg-white rounded-3xl border border-emerald-950/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-3xl overflow-hidden bg-[#DCFCE7] border-2 border-[#15803D]/25 shrink-0 flex items-center justify-center">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display text-2xl font-bold text-[#064E3B]">{user.full_name[0]}</span>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-[#15803D]">{user.role_name}</p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">{user.full_name}</h1>
            <div className="mt-1.5 space-y-1 text-xs text-[#64748B]">
              <p className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                <span>{user.email}</span>
              </p>
              <p className="flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" />
                <span>{user.phone_number}</span>
              </p>
              <p className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>
                  {user.address || `${user.barangay_name || ''}, ${user.municipality_name || 'Oriental Mindoro'}`}
                </span>
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAdminPortal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#064E3B] hover:bg-[#15803D] text-white text-xs font-semibold min-h-[44px] whitespace-nowrap self-start sm:self-center"
        >
          <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
          <span>{user.role_slug === 'admin' ? 'Open Admin Dashboard' : 'Admin Dashboard'}</span>
        </button>
      </section>

      {/* User Statistics */}
      <section className="bg-white rounded-3xl border border-emerald-950/10 p-5 grid grid-cols-3 divide-x divide-slate-100">
        <div className="pr-3 text-center sm:text-left">
          <p className="font-mono text-2xl font-bold text-[#15803D] tabular-nums">{user.stats.totalReports}</p>
          <p className="text-xs text-[#64748B] mt-0.5">Total Reports</p>
        </div>
        <div className="px-3 text-center sm:text-left">
          <p className="font-mono text-2xl font-bold text-[#064E3B] tabular-nums">{user.stats.joinedEvents}</p>
          <p className="text-xs text-[#64748B] mt-0.5">Joined Events</p>
        </div>
        <div className="pl-3 text-center sm:text-left">
          <p className="font-mono text-2xl font-bold text-[#1F2937] tabular-nums">{user.stats.earnedBadges}</p>
          <p className="text-xs text-[#64748B] mt-0.5">Earned Badges</p>
        </div>
      </section>

      {/* Badges Showcase */}
      {badges.length > 0 && (
        <section className="bg-white rounded-3xl border border-emerald-950/10 p-5">
          <h2 className="font-display text-base font-bold text-[#1F2937] mb-3">Earned Eco Badges</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {badges.map((b) => (
              <div key={b.id} className="p-3.5 rounded-2xl bg-[#F0FDF4] border border-emerald-950/10 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#064E3B]">{b.badge_name}</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">{b.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Profile Menu */}
      <section className="bg-white rounded-3xl border border-emerald-950/10 divide-y divide-slate-100 overflow-hidden">
        {menuItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-[#F0FDF4]/60 transition-colors text-left min-h-[60px]"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1F2937]">{item.label}</p>
                  <p className="text-xs text-[#64748B]">{item.desc}</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
            </button>
          );
        })}

        <button
          type="button"
          onClick={onLogout}
          className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-red-50 transition-colors text-left min-h-[60px]"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-[#DC2626] flex items-center justify-center shrink-0">
              <LogOut className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#DC2626]">Logout</p>
              <p className="text-xs text-[#64748B]">Sign out of your EcoHub Mindoro session</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#DC2626] shrink-0" />
        </button>
      </section>

      {/* Waste Segregation Guide Modal */}
      {guideOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 max-h-[88vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Leaf className="w-5 h-5 text-[#15803D]" />
                <h3 className="font-display text-lg font-bold text-[#1F2937]">RA 9003 Waste Segregation Guide</h3>
              </div>
              <button type="button" onClick={() => setGuideOpen(false)} className="p-2 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-2xl bg-[#DCFCE7] border border-emerald-200">
                <p className="font-bold text-[#064E3B] text-sm">1. Biodegradable (Nabubulok)</p>
                <p className="text-[#1F2937] mt-1">
                  Kitchen scraps, fruit peelings, fish/meat leftovers, garden leaves, and twigs. Ideal for backyard composting or Barangay MRF compost pits.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200">
                <p className="font-bold text-sky-900 text-sm">2. Recyclable (Narerecycle)</p>
                <p className="text-[#1F2937] mt-1">
                  Clean &amp; dry PET bottles, aluminum cans, glass jars, clean cardboard, scrap paper, and HDPE containers. Drop off at your Barangay MRF.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-100 border border-slate-200">
                <p className="font-bold text-slate-900 text-sm">3. Residual (Di-nabubulok)</p>
                <p className="text-[#1F2937] mt-1">
                  Sachets, soiled wrappers, diapers, sanitary napkins, and worn footwear. Tie securely for scheduled residual collection days.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200">
                <p className="font-bold text-[#DC2626] text-sm">4. Special &amp; Hazardous Waste</p>
                <p className="text-[#1F2937] mt-1">
                  Busted fluorescent bulbs, batteries, expired medicines, paint cans, and e-waste. Never mix with household bins; request special MENRO/CENRO pickup.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#1F2937]">Profile &amp; Location Settings</h3>
              <button type="button" onClick={() => setSettingsOpen(false)} className="p-2 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            {savedNotice && (
              <div className="p-3 rounded-xl bg-[#DCFCE7] text-xs text-[#064E3B] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                <span>Profile updated successfully!</span>
              </div>
            )}
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1F2937] mb-1">Contact Number</label>
                <input
                  type="text"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1F2937] mb-1">Municipality</label>
                  <select
                    value={municipalityId}
                    onChange={(e) => {
                      const nextId = Number(e.target.value);
                      setMunicipalityId(nextId);
                      const found = municipalities.find((m) => m.id === nextId);
                      if (found?.barangays[0]) setBarangayId(found.barangays[0].id);
                    }}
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
                    value={barangayId}
                    onChange={(e) => setBarangayId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white min-h-[44px]"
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
                <label className="block text-xs font-medium text-[#1F2937] mb-1">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm min-h-[44px]"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-[#15803D] text-white text-sm font-semibold min-h-[46px]"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Help & Support Modal */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#1F2937]">Help &amp; Oriental Mindoro ENRO Support</h3>
              <button type="button" onClick={() => setHelpOpen(false)} className="p-2 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-[#1F2937]">
              <p className="text-[#64748B]">
                For urgent hazardous spills or uncollected waste complaints, reach your local environmental office:
              </p>
              <div className="p-3.5 rounded-2xl bg-[#F0FDF4] border border-emerald-950/10 space-y-1">
                <p className="font-bold text-[#064E3B]">PG-ENRO Oriental Mindoro</p>
                <p>Provincial Capitol Complex, Camilmil, Calapan City</p>
                <p className="font-mono">Hotline: (043) 288-1000</p>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#F0FDF4] border border-emerald-950/10 space-y-1">
                <p className="font-bold text-[#064E3B]">CENRO Calapan City</p>
                <p>City Hall Compound, Calapan City</p>
                <p className="font-mono">Email: cenro@calapancity.gov.ph</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
