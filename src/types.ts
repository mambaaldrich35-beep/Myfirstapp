export type RoleSlug = 'admin' | 'barangay_staff' | 'garbage_collector' | 'community_member';

export interface Barangay {
  id: number;
  municipality_id: number;
  name: string;
}

export interface Municipality {
  id: number;
  name: string;
  type: string;
  lat: number;
  lng: number;
  zip_code: string;
  barangays: Barangay[];
}

export interface UserStats {
  totalReports: number;
  joinedEvents: number;
  earnedBadges: number;
  unreadNotifications: number;
}

export interface UserProfile {
  id: number;
  full_name: string;
  email: string;
  phone_number: string;
  role_id: number;
  role_name: string;
  role_slug: RoleSlug;
  municipality_id: number | null;
  municipality_name: string | null;
  barangay_id: number | null;
  barangay_name: string | null;
  address: string;
  avatar_url: string;
  status: string;
  created_at: string;
  stats: UserStats;
}

export interface GarbageReport {
  id: number;
  tracking_code: string;
  user_id: number;
  municipality_id: number;
  municipality_name: string;
  barangay_id: number;
  barangay_name: string;
  reporter_name: string;
  collector_name?: string | null;
  assigned_collector_id?: number | null;
  category: string;
  description: string;
  lat: number;
  lng: number;
  location_label: string;
  status: 'Pending' | 'Under Review' | 'Approved' | 'In Progress' | 'Resolved' | 'Rejected';
  image_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollectionSchedule {
  id: number;
  municipality_id: number;
  municipality_name: string;
  barangay_id: number;
  barangay_name: string;
  waste_type: string;
  schedule_period: 'This Week' | 'Next Week' | 'Daily Collection';
  collection_day: string;
  collection_date: string;
  collection_time: string;
  truck_unit: string;
  status: string;
  notes: string;
}

export interface PickupRequest {
  id: number;
  user_id: number;
  municipality_id: number;
  municipality_name: string;
  barangay_id: number;
  barangay_name: string;
  requester_name?: string;
  address: string;
  waste_type: string;
  preferred_date: string;
  notes: string;
  status: string;
  created_at: string;
}

export interface CleanupEvent {
  id: number;
  title: string;
  category: string;
  description: string;
  event_date: string;
  event_time: string;
  location: string;
  municipality_id: number;
  municipality_name: string;
  organizer: string;
  banner_url: string;
  max_participants: number;
  participants_count: number;
  joined_by_me: number | boolean;
  status: string;
}

export interface AppNotification {
  id: number;
  user_id: number | null;
  type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface UserBadge {
  id: number;
  user_id: number;
  badge_name: string;
  description: string;
  earned_at: string;
}

export interface EnvironmentalActivity {
  id: number;
  title: string;
  type: string;
  summary: string;
  municipality_id: number | null;
  municipality_name: string | null;
  published_at: string;
}

export interface AiMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  has_attachment?: number;
  created_at: string;
}

export interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    totalReports: number;
    resolvedReports: number;
    pendingReports: number;
    cleanedAreas: number;
    totalEvents: number;
    aiTotalMessages: number;
    aiConversations: number;
  };
  reportsByMunicipality: Array<{ name: string; count: number }>;
  reportsByCategory: Array<{ category: string; count: number }>;
  reportsByStatus: Array<{ status: string; count: number }>;
  recentAiQueries: Array<{ id: number; content: string; created_at: string; user_name: string; municipality_name: string | null }>;
  auditLogs: Array<{ id: number; actor_name: string | null; action: string; target_type: string; target_id: number | null; details: string; created_at: string }>;
}

export type MobileTab = 'home' | 'map' | 'chat' | 'notifications' | 'profile';
export type SubView = null | 'report' | 'schedule' | 'events' | 'segregation' | 'my-reports';
