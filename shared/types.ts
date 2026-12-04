export const reactionTypes = ['aware', 'chaotic', 'conceptual', 'monotonous', 'insane'] as const;
export type ReactionType = (typeof reactionTypes)[number];
export interface User {
  id: number;
  username: string;
  role: string;
  created_at?: string;
  avatar_url?: string | null;
}
export interface AccountUser extends User {
  is_owner?: boolean;
  email: string | null;
  bio: string;
  username_changed_at: string | null;
  next_username_change_at: string;
  philosophy?: string;
  gender?: 'male' | 'female' | null;
  interests?: string[];
}
export interface ProfilePatch {
  username?: string;
  bio?: string;
  philosophy?: string;
  gender?: 'male' | 'female' | null;
  interests?: string[];
}
export const themeIds = [
  'sage',
  'carmine',
  'violet',
  'sand',
  'north',
  'forest',
  'chalk',
  'graphite',
  'agora',
  'lyceum',
] as const;
export type ThemeId = (typeof themeIds)[number];
export const fontIds = [
  'author',
  'golos',
  'manrope',
  'onest',
  'montserrat',
  'noto-sans',
  'noto-serif',
] as const;
export type FontId = (typeof fontIds)[number];
export const patternIds = ['none', 'dots', 'grid', 'diagonal', 'orbits', 'waves'] as const;
export type PatternId = (typeof patternIds)[number];
export interface AppearanceSettings {
  theme: ThemeId;
  font: FontId;
  pattern: PatternId;
  weight: number;
  textSize: number;
  headingSize: number;
  interfaceSize: number;
}
export interface PrivacySettings {
  showPersonalInfo: boolean;
  showAchievements: boolean;
  showReflexions: boolean;
  showInterlocutors: boolean;
  allowInvitations: boolean;
  incomingDailyLimit: number;
}
export interface UserSettings {
  version: number;
  appearance: AppearanceSettings;
  privacy: PrivacySettings;
  invitationUsage: { receivedToday: number; resetsAt: string };
}
export interface SettingsPatch {
  version: number;
  appearance?: Partial<AppearanceSettings>;
  privacy?: Partial<PrivacySettings>;
}
export interface PublicProfile extends User {
  bio?: string;
  philosophy?: string;
  gender?: 'male' | 'female' | null;
  interests?: string[];
  visibility: Pick<
    PrivacySettings,
    'showPersonalInfo' | 'showAchievements' | 'showReflexions' | 'showInterlocutors'
  >;
  relationship: 'self' | 'none' | 'pending' | 'accepted';
  invitations: { allowed: boolean; reason: 'disabled' | 'limit' | null; resetsAt: string };
}
export interface ProfileReflexion extends Reflexion {
  object_title: string;
}
export interface AuthResponse {
  token: string;
  user: AccountUser;
}
export interface RegistrationChallenge {
  verificationRequired: true;
  challengeId: string;
  expiresAt: string;
  resendAt: string;
}
export interface Artifact {
  title: string;
  description?: string;
}
export interface HashtagSummary {
  tag: string;
  count: number;
}
export interface Observation {
  pinned?: boolean;
  closed?: boolean;
  id: number;
  author_id: number;
  author_name: string;
  author_avatar_url?: string | null;
  title: string;
  description: string;
  artifacts: Artifact[];
  tags: string[];
  created_at: string;
  reflexion_count: number;
  reactions: Partial<Record<ReactionType, number>>;
  my_reaction: ReactionType | null;
  is_saved?: boolean;
}
export const threadReactionTypes = ['aware', 'chaotic'] as const;
export type ThreadReactionType = (typeof threadReactionTypes)[number];
export interface ReflexionReactions {
  reactions: Partial<Record<ThreadReactionType, number>>;
  my_reaction: ThreadReactionType | null;
}
export interface Reflexion {
  removed?: boolean;
  id: number;
  object_id: number;
  author_id: number;
  author_name: string;
  author_avatar_url?: string | null;
  content: string;
  created_at: string;
  parent_id?: number | null;
  reactions?: ReflexionReactions['reactions'];
  my_reaction?: ThreadReactionType | null;
}
export type LibrarySection = 'saved' | 'aware' | 'chaotic';
export type LibraryEntry =
  | { kind: 'observation'; activity_at: string; observation: Observation }
  | { kind: 'reflexion'; activity_at: string; reflexion: ProfileReflexion };
export interface LibraryPage {
  items: LibraryEntry[];
  hasMore: boolean;
}
export interface ObservationDetail extends Observation {
  chronicle?: import('./chronicles.js').ObservationChronicle;
  reflexions: Reflexion[];
}
export interface CreateObservation {
  title: string;
  description: string;
  artifacts: Artifact[];
  tags: string[];
}
export interface ReflectionStats {
  objects_created: number;
  reflexions_given: number;
  reactions_received: Partial<Record<ReactionType, number>>;
}
export interface Achievement {
  id: string;
  title: string;
  desc: string;
  icon: string;
  unlocked: boolean;
}
export interface Rank {
  id: string;
  name: string;
  minAchievements: number;
  desc: string;
}
export interface Achievements {
  achievements: Achievement[];
  unlockedCount: number;
  currentRank: Rank;
  nextRank: Rank | null;
}
export interface DialogRequest {
  id: number;
  from_user_id: number;
  to_user_id: number;
  from_username: string;
  from_role: string;
  from_avatar_url?: string | null;
  status: string;
  created_at: string;
}
export interface Message {
  id: number;
  from_user_id: number;
  to_user_id: number;
  content: string;
  created_at: string;
}
export interface DailyPrompt {
  prompt: string;
  date: string;
}
