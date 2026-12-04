export const CHRONICLE_DAY = 86_400_000;
export const CHRONICLE_WEEK = 7 * CHRONICLE_DAY;
export type ChroniclePhase = 'voting' | 'discussion' | 'archived';
export function chroniclePhase(now: number, votingEndsAt: number, endsAt: number): ChroniclePhase {
  return now < votingEndsAt ? 'voting' : now < endsAt ? 'discussion' : 'archived';
}
export interface ChronicleTopic {
  title: string;
  description: string;
}
export interface TopicSuggestion extends ChronicleTopic {
  id: string;
  round_id: number;
  user_id: number;
  created_at: number;
  status: 'new' | 'reviewed';
  username?: string;
}
export interface TopicSuggestionWindow {
  serverNow: number;
  opensAt: number;
  closesAt: number;
  suggestion: TopicSuggestion | null;
}
export interface ChronicleOption extends ChronicleTopic {
  id: number;
  position: number;
  votes: number;
}
export interface ChronicleRound {
  id: number;
  number: number;
  phase: ChroniclePhase;
  startsAt: number;
  votingEndsAt: number;
  endsAt: number;
  options: ChronicleOption[];
  totalVotes: number;
  myVote: number | null;
  winnerId: number | null;
  observationId: number | null;
  reflexionCount: number;
  reactionCount: number;
}
export interface ChronicleCurrent {
  serverNow: number;
  current: ChronicleRound;
  canManage: boolean;
}
export interface ChronicleArchive {
  items: ChronicleRound[];
  hasMore: boolean;
}
export interface ChronicleManagement {
  version: number;
  nextStartsAt: number;
  topics: ChronicleTopic[];
  custom: boolean;
}
export interface ObservationChronicle {
  roundId: number;
  number: number;
  endsAt: number;
  serverNow: number;
}
