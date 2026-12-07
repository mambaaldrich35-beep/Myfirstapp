import React, { useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Clock, MapPin, Users, X, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api';
import type { CleanupEvent } from '../types';

interface CleanupEventsScreenProps {
  events: CleanupEvent[];
  onBack: () => void;
  onEventsUpdated: () => void;
}

const EVENT_CATEGORIES = [
  'All',
  'Coastal Clean-Up',
  'Tree Planting',
  'Community Clean-Up Drive',
  'Environmental Awareness',
];

export const CleanupEventsScreen: React.FC<CleanupEventsScreenProps> = ({
  events,
  onBack,
  onEventsUpdated,
}) => {
  const [category, setCategory] = useState('All');
  const [selectedEvent, setSelectedEvent] = useState<CleanupEvent | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (category === 'All') return events;
    return events.filter((e) => e.category === category);
  }, [events, category]);

  const handleJoin = async (eventId: number) => {
    setBusyId(eventId);
    setFeedback(null);
    try {
      await apiFetch(`/api/events/${eventId}/join`, { method: 'POST' });
      setFeedback('You are registered for this environmental activity!');
      onEventsUpdated();
      if (selectedEvent?.id === eventId) {
        setSelectedEvent({
          ...selectedEvent,
          joined_by_me: true,
          participants_count: selectedEvent.participants_count + 1,
        });
      }
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Unable to join event.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (eventId: number) => {
    setBusyId(eventId);
    setFeedback(null);
    try {
      await apiFetch(`/api/events/${eventId}/cancel`, { method: 'POST' });
      setFeedback('Your event participation was cancelled.');
      onEventsUpdated();
      if (selectedEvent?.id === eventId) {
        setSelectedEvent({
          ...selectedEvent,
          joined_by_me: false,
          participants_count: Math.max(0, selectedEvent.participants_count - 1),
        });
      }
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Unable to cancel participation.');
    } finally {
      setBusyId(null);
    }
  };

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
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">Clean-Up Events</h1>
          <p className="text-xs text-[#64748B]">Join community clean-ups, coastal drives, and tree planting in Mindoro</p>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {EVENT_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] border transition-colors ${
              category === cat
                ? 'bg-[#15803D] text-white border-[#15803D]'
                : 'bg-white text-[#1F2937] border-emerald-950/10 hover:bg-[#F0FDF4]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-2xl bg-[#DCFCE7] border border-emerald-300 text-xs text-[#064E3B] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Event Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filtered.map((ev) => {
          const isJoined = Boolean(ev.joined_by_me);
          return (
            <article
              key={ev.id}
              className="bg-white rounded-3xl border border-emerald-950/10 overflow-hidden flex flex-col"
            >
              <div className="relative h-44 bg-[#064E3B]">
                <img
                  src={ev.banner_url || '/src/assets/images/event_coastal_cleanup_1796635567326.jpg'}
                  alt={ev.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 text-white">
                  <p className="text-[11px] font-medium text-[#DCFCE7]">
                    {ev.category} · {ev.municipality_name}
                  </p>
                  <h2 className="font-display text-lg font-bold leading-snug">{ev.title}</h2>
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <p className="text-xs text-[#64748B] leading-relaxed">{ev.description}</p>
                  <div className="space-y-1.5 pt-1 text-xs text-[#1F2937]">
                    <p className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span className="font-mono tabular-nums">{ev.event_date}</span>
                      <span className="text-[#64748B]">·</span>
                      <Clock className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span>{ev.event_time}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span>{ev.location}</span>
                    </p>
                    <p className="flex items-center gap-2 text-[#64748B]">
                      <Users className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span className="font-mono tabular-nums text-[#1F2937] font-semibold">
                        {ev.participants_count} / {ev.max_participants}
                      </span>
                      <span>volunteers joined · Organized by {ev.organizer}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  {isJoined ? (
                    <button
                      type="button"
                      disabled={busyId === ev.id}
                      onClick={() => handleCancel(ev.id)}
                      className="flex-1 py-2.5 px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-semibold min-h-[44px]"
                    >
                      {busyId === ev.id ? 'Updating...' : 'Cancel Participation'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === ev.id}
                      onClick={() => handleJoin(ev.id)}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-[#15803D] hover:bg-[#064E3B] text-white text-xs font-semibold min-h-[44px]"
                    >
                      {busyId === ev.id ? 'Joining...' : 'Join Event'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="py-2.5 px-4 rounded-xl bg-[#DCFCE7] hover:bg-emerald-200/70 text-[#064E3B] text-xs font-semibold min-h-[44px] whitespace-nowrap"
                  >
                    View Details
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Event Details Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="relative h-48">
              <img
                src={selectedEvent.banner_url || '/src/assets/images/event_coastal_cleanup_1796635567326.jpg'}
                alt={selectedEvent.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Close details"
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-black/60 text-white flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#15803D]">
                  {selectedEvent.category} · {selectedEvent.municipality_name}
                </p>
                <h3 className="font-display text-xl font-bold text-[#1F2937] mt-0.5">{selectedEvent.title}</h3>
              </div>
              <p className="text-sm text-[#1F2937] leading-relaxed">{selectedEvent.description}</p>
              <div className="space-y-2 text-xs bg-[#F0FDF4] p-4 rounded-2xl border border-emerald-950/10">
                <p>
                  <span className="font-semibold text-[#064E3B]">Date &amp; Time:</span> {selectedEvent.event_date} ·{' '}
                  {selectedEvent.event_time}
                </p>
                <p>
                  <span className="font-semibold text-[#064E3B]">Location:</span> {selectedEvent.location}
                </p>
                <p>
                  <span className="font-semibold text-[#064E3B]">Organizer:</span> {selectedEvent.organizer}
                </p>
                <p>
                  <span className="font-semibold text-[#064E3B]">Volunteers:</span> {selectedEvent.participants_count} of{' '}
                  {selectedEvent.max_participants} slots filled
                </p>
              </div>
              <div className="flex gap-3">
                {Boolean(selectedEvent.joined_by_me) ? (
                  <button
                    type="button"
                    onClick={() => handleCancel(selectedEvent.id)}
                    className="flex-1 py-3 rounded-xl border border-red-200 bg-red-50 text-[#DC2626] text-sm font-semibold min-h-[48px]"
                  >
                    Cancel Participation
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleJoin(selectedEvent.id)}
                    className="flex-1 py-3 rounded-xl bg-[#15803D] text-white text-sm font-semibold min-h-[48px]"
                  >
                    Join Event
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
