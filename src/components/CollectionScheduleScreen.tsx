import React, { useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Clock, MapPin, Search, Truck } from 'lucide-react';
import type { CollectionSchedule, Municipality } from '../types';

interface CollectionScheduleScreenProps {
  municipalities: Municipality[];
  schedules: CollectionSchedule[];
  defaultMunicipalityId?: number | null;
  onBack: () => void;
}

const PERIOD_TABS = ['All', 'This Week', 'Next Week', 'Daily Collection'] as const;

export const CollectionScheduleScreen: React.FC<CollectionScheduleScreenProps> = ({
  municipalities,
  schedules,
  defaultMunicipalityId,
  onBack,
}) => {
  const [period, setPeriod] = useState<(typeof PERIOD_TABS)[number]>('All');
  const [municipalityId, setMunicipalityId] = useState<string>(defaultMunicipalityId ? String(defaultMunicipalityId) : 'all');
  const [barangayId, setBarangayId] = useState<string>('all');
  const [search, setSearch] = useState('');

  const selectedMuni = municipalities.find((m) => String(m.id) === municipalityId);
  const barangays = selectedMuni?.barangays || [];

  const filtered = useMemo(() => {
    return schedules.filter((s) => {
      if (period !== 'All' && s.schedule_period !== period) return false;
      if (municipalityId !== 'all' && String(s.municipality_id) !== municipalityId) return false;
      if (barangayId !== 'all' && String(s.barangay_id) !== barangayId) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          s.municipality_name.toLowerCase().includes(q) ||
          s.barangay_name.toLowerCase().includes(q) ||
          s.waste_type.toLowerCase().includes(q) ||
          s.collection_day.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [schedules, period, municipalityId, barangayId, search]);

  return (
    <div className="space-y-5 pb-10">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-emerald-950/10 flex items-center justify-center text-[#1F2937] hover:bg-[#DCFCE7]/50"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">Collection Schedule</h1>
          <p className="text-xs text-[#64748B]">All 14 municipalities and Calapan City of Oriental Mindoro</p>
        </div>
      </div>

      {/* Period Segmented Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-white rounded-xl border border-emerald-950/10 overflow-x-auto">
        {PERIOD_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setPeriod(tab)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] transition-colors ${
              period === tab ? 'bg-[#15803D] text-white' : 'text-[#64748B] hover:text-[#1F2937]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Municipality & Barangay Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select
          value={municipalityId}
          onChange={(e) => {
            setMunicipalityId(e.target.value);
            setBarangayId('all');
          }}
          className="px-3.5 py-2.5 rounded-xl border border-emerald-950/15 bg-white text-sm min-h-[44px]"
        >
          <option value="all">All Oriental Mindoro LGUs (15)</option>
          {municipalities.map((m) => (
            <option key={m.id} value={String(m.id)}>
              {m.name}
            </option>
          ))}
        </select>

        <select
          value={barangayId}
          onChange={(e) => setBarangayId(e.target.value)}
          disabled={municipalityId === 'all'}
          className="px-3.5 py-2.5 rounded-xl border border-emerald-950/15 bg-white text-sm min-h-[44px] disabled:opacity-50"
        >
          <option value="all">All Barangays</option>
          {barangays.map((b) => (
            <option key={b.id} value={String(b.id)}>
              {b.name}
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by waste type or day..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-emerald-950/15 bg-white text-sm min-h-[44px]"
          />
        </div>
      </div>

      {/* Schedule List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-emerald-950/10 p-8 text-center">
          <Calendar className="w-9 h-9 text-[#64748B] mx-auto mb-2" />
          <p className="font-display font-bold text-[#1F2937]">No matching schedules</p>
          <p className="text-xs text-[#64748B] mt-1 mb-4">Try selecting &quot;All Oriental Mindoro LGUs&quot; or clearing your filter.</p>
          <button
            type="button"
            onClick={() => {
              setPeriod('All');
              setMunicipalityId('all');
              setBarangayId('all');
              setSearch('');
            }}
            className="px-4 py-2 rounded-xl bg-[#15803D] text-white text-xs font-semibold min-h-[40px]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-3xl border border-emerald-950/10 p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#15803D] font-medium">
                    {item.schedule_period} · {item.collection_day}
                  </p>
                  <h2 className="font-display text-base font-bold text-[#1F2937] mt-0.5">{item.waste_type}</h2>
                  <p className="text-xs text-[#64748B] mt-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#15803D]" />
                    <span>
                      {item.barangay_name}, {item.municipality_name}
                    </span>
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold shrink-0 ${
                    item.status === 'Completed'
                      ? 'text-[#15803D]'
                      : item.status === 'In Progress'
                      ? 'text-blue-700'
                      : 'text-[#064E3B]'
                  }`}
                >
                  {item.status}
                </span>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1F2937]">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                  {item.collection_date}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-[#64748B]" />
                  {item.collection_time}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                  <Truck className="w-3.5 h-3.5" />
                  {item.truck_unit}
                </span>
              </div>
              {item.notes && <p className="text-xs text-[#64748B]">{item.notes}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
