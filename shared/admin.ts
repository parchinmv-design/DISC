export type AdminSection =
  'overview' | 'objects' | 'reflexions' | 'users' | 'reports' | 'chronicles' | 'announcement' | 'audit';
export interface AdminAccess {
  unlocked: boolean;
  expiresAt: number | null;
}
export interface AdminPage<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
export interface AdminObject {
  id: number;
  title: string;
  author_id: number;
  author_name: string;
  created_at: string;
  pinned: number;
  closed: number;
  replies: number;
  chronicle: boolean;
}
export interface AdminReflexion {
  id: number;
  object_id: number;
  object_title: string;
  author_id: number;
  author_name: string;
  content: string;
  created_at: string;
  removed: number;
}
export interface AdminUser {
  id: number;
  username: string;
  created_at: string;
  is_owner: boolean;
  observations: number;
  replies: number;
  restriction: { kind: 'blocked' | 'publishing'; reason: string; expires_at: number | null } | null;
}
export interface AdminReport {
  id: string;
  target_type: 'object' | 'reflexion' | 'user';
  target_id: number;
  reporter_name: string;
  reason: string;
  details: string;
  created_at: number;
  status: 'open' | 'resolved' | 'dismissed';
  resolution: string;
  target_text: string | null;
  object_id: number | null;
}
export interface AdminAudit {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: number | null;
  reason: string;
  metadata: string;
  created_at: number;
}
export interface AdminOverview {
  users: number;
  objects: number;
  reflexions: number;
  openReports: number;
  restricted: number;
  registrationsWeek: number;
  objectsWeek: number;
  repliesWeek: number;
}
export interface Announcement {
  title: string;
  body: string;
  active: boolean;
  version: number;
}
