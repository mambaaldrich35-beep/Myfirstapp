import React, { useMemo, useState } from 'react';
import { Bell, Bot, Calendar, CheckCheck, FileText, Megaphone } from 'lucide-react';
import { apiFetch } from '../api';
import type { AppNotification } from '../types';

interface NotificationsScreenProps {
  notifications: AppNotification[];
  onRefresh: () => void;
}

const NOTIF_TYPES = [
  'All',
  'Garbage Report Update',
  'Collection Reminder',
  'Upcoming Event',
  'Environmental Announcement',
  'AI Assistant Update',
];

function iconForType(type: string) {
  switch (type) {
    case 'Garbage Report Update':
      return FileText;
    case 'Collection Reminder':
      return Calendar;
    case 'Upcoming Event':
      return Bell;
    case 'AI Assistant Update':
      return Bot;
    default:
      return Megaphone;
  }
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({ notifications, onRefresh }) => {
  const [filter, setFilter] = useState('All');

  const filtered = useMemo(() => {
    if (filter === 'All') return notifications;
    return notifications.filter((n) => n.type === filter);
  }, [notifications, filter]);

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  const markRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    onRefresh();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    onRefresh();
  };

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F2937]">Notifications</h1>
          <p className="text-xs text-[#64748B]">
            Report updates, collection reminders, events, and Mindoro alerts · {unreadCount} unread
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#DCFCE7] hover:bg-emerald-200/70 text-[#064E3B] text-xs font-semibold min-h-[42px] self-start"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark All as Read</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {NOTIF_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilter(t)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] border transition-colors ${
              filter === t
                ? 'bg-[#15803D] text-white border-[#15803D]'
                : 'bg-white text-[#1F2937] border-emerald-950/10 hover:bg-[#F0FDF4]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-3xl border border-emerald-950/10 divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748B]">No notifications in this category.</div>
        ) : (
          filtered.map((n) => {
            const Icon = iconForType(n.type);
            const isUnread = n.is_read === 0;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => isUnread && markRead(n.id)}
                className={`w-full p-4 sm:p-5 text-left flex items-start gap-3.5 transition-colors ${
                  isUnread ? 'bg-[#F0FDF4]/80 hover:bg-[#DCFCE7]/40' : 'hover:bg-slate-50'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isUnread ? 'bg-[#15803D] text-white' : 'bg-slate-100 text-[#64748B]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#15803D]">{n.type}</span>
                    <span className="text-[11px] font-mono text-[#64748B]">{n.created_at}</span>
                  </div>
                  <p className={`text-sm mt-0.5 ${isUnread ? 'font-bold text-[#1F2937]' : 'font-medium text-[#1F2937]'}`}>
                    {n.title}
                  </p>
                  <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{n.message}</p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
