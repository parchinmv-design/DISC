import type {
  Achievements,
  AuthResponse,
  RegistrationChallenge,
  CreateObservation,
  DailyPrompt,
  DialogRequest,
  HashtagSummary,
  Message,
  Observation,
  ObservationDetail,
  ReactionType,
  ReflectionStats,
  Reflexion,
  User,
  AccountUser,
  PublicProfile,
  ProfileReflexion,
  UserSettings,
  SettingsPatch,
  ProfilePatch,
  ThreadReactionType,
  ReflexionReactions,
  LibrarySection,
  LibraryPage,
} from '../../shared/types';
import { ApiError, readResponse } from './http';
import type {
  ChronicleArchive,
  ChronicleCurrent,
  ChronicleManagement,
  ChronicleTopic,
} from '../../shared/chronicles';
export { ApiError } from './http';
type SessionChange = 'changed' | 'expired';
const sessionListeners = new Set<(reason: SessionChange) => void>();
let activeToken: string | null = null;
let verified = false;
const persistedToken = () => localStorage.getItem('disc_token');
const sessionChanged = (reason: SessionChange) => {
  for (const listener of sessionListeners) listener(reason);
};
export function subscribeSession(listener: (reason: SessionChange) => void) {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}
export const tokenStorage = {
  get: () => activeToken,
  restore: () => {
    activeToken = persistedToken();
    verified = false;
    return activeToken;
  },
  confirm: (token: string) => {
    if (activeToken !== token || persistedToken() !== token) return false;
    verified = true;
    return true;
  },
  isCurrent: (token: string | null) => activeToken === token && persistedToken() === token,
  isVerified: () => verified && activeToken !== null && activeToken === persistedToken(),
  set: (token: string) => {
    localStorage.setItem('disc_token', token);
    activeToken = token;
    verified = true;
  },
  clear: () => {
    localStorage.removeItem('disc_token');
    activeToken = null;
    verified = false;
  },
  expire: (token: string) => {
    if (activeToken !== token) return;
    if (persistedToken() !== token) {
      sessionChanged('changed');
      return;
    }
    tokenStorage.clear();
    sessionChanged('expired');
  },
  synchronize: () => {
    if (activeToken !== persistedToken()) {
      sessionChanged('changed');
      return false;
    }
    return true;
  },
};
async function request<T>(
  endpoint: string,
  method = 'GET',
  body?: unknown,
  contentType?: string,
): Promise<T> {
  const credentials = endpoint.startsWith('/auth/') && endpoint !== '/auth/me';
  const credentialSnapshot = credentials ? persistedToken() : null;
  if (!credentials && !tokenStorage.synchronize())
    throw new ApiError(409, 'Аккаунт изменён в другой вкладке. Дождитесь обновления и повторите действие.');
  const token = tokenStorage.get();
  if (!credentials && token && !verified && endpoint !== '/auth/me')
    throw new ApiError(409, 'Проверяем сессию. Повторите действие через мгновение.');
  try {
    const response = await fetch(`/api${endpoint}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': contentType ?? 'application/json' } : {}),
        ...(!credentials && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: contentType ? (body as Blob) : JSON.stringify(body) } : {}),
    });
    if (!credentials && !tokenStorage.isCurrent(token)) {
      tokenStorage.synchronize();
      throw new ApiError(409, 'Аккаунт изменился. Повторите действие в текущей сессии.');
    }
    const data = await readResponse<T>(response);
    if (credentials && persistedToken() !== credentialSnapshot) {
      tokenStorage.synchronize();
      throw new ApiError(409, 'Аккаунт изменился в другой вкладке. Повторите вход при необходимости.');
    }
    if (!credentials && !tokenStorage.isCurrent(token)) {
      tokenStorage.synchronize();
      throw new ApiError(409, 'Аккаунт изменился. Повторите действие в текущей сессии.');
    }
    return data;
  } catch (error) {
    if (
      !credentials &&
      token &&
      error instanceof ApiError &&
      error.status === 401 &&
      !(endpoint === '/me/email' && error.code === 'INVALID_PASSWORD')
    )
      tokenStorage.expire(token);
    if (error instanceof TypeError)
      throw new Error('Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.');
    throw error;
  }
}
export const api = {
  announcement: () =>
    request<{ announcement: import('../../shared/admin').Announcement | null }>('/announcement'),
  report: (
    target_type: 'object' | 'reflexion' | 'user',
    target_id: number,
    reason: string,
    details: string,
  ) => request<{ ok: true }>('/reports', 'POST', { target_type, target_id, reason, details }),
  getChronicle: () => request<ChronicleCurrent>('/chronicles/current'),
  getChronicleArchive: (offset = 0) => request<ChronicleArchive>(`/chronicles?offset=${offset}&limit=12`),
  voteChronicle: (id: number, optionId: number) =>
    request<ChronicleCurrent>(`/chronicles/${id}/vote`, 'POST', { optionId }),
  getChronicleManagement: () => request<ChronicleManagement>('/chronicles/manage'),
  updateChronicleManagement: (version: number, topics: ChronicleTopic[]) =>
    request<ChronicleManagement>('/chronicles/manage', 'PATCH', { version, topics }),
  login: (identity: string, password: string, legacy = false) =>
    request<AuthResponse>('/auth/login', 'POST', { [legacy ? 'username' : 'email']: identity, password }),
  register: (email: string, username: string, password: string) =>
    request<RegistrationChallenge>('/auth/register', 'POST', { email, username, password }),
  verifyEmail: (challengeId: string, code: string) =>
    request<AuthResponse>('/auth/verify-email', 'POST', { challengeId, code }),
  resendCode: (challengeId: string) =>
    request<RegistrationChallenge>('/auth/resend-code', 'POST', { challengeId }),
  me: () => request<AccountUser>('/auth/me'),
  updateProfile: (data: ProfilePatch) => request<AccountUser>('/me/profile', 'PATCH', data),
  uploadAvatar: (file: File) => request<AccountUser>('/me/avatar', 'PUT', file, file.type),
  removeAvatar: () => request<AccountUser>('/me/avatar', 'DELETE'),
  bindEmail: (email: string, password: string) =>
    request<RegistrationChallenge>('/me/email', 'POST', { email, password }),
  verifyBoundEmail: (challengeId: string, code: string) =>
    request<AccountUser>('/me/email/verify', 'POST', { challengeId, code }),
  getSettings: () => request<UserSettings>('/me/settings'),
  updateSettings: (data: SettingsPatch) => request<UserSettings>('/me/settings', 'PATCH', data),
  getObjects: () => request<Observation[]>('/objects'),
  getHashtags: (query = '') =>
    request<HashtagSummary[]>(`/hashtags?${new URLSearchParams({ q: query, limit: '24' })}`),
  searchObjects: (query: string) => request<Observation[]>(`/objects/search?${query}`),
  getRandomObject: () => request<Observation>('/objects/random'),
  getObject: (id: number) => request<ObservationDetail>(`/objects/${id}`),
  createObject: (data: CreateObservation) => request<Observation>('/objects', 'POST', data),
  addReflexion: (id: number, content: string, parent_id?: number | null) =>
    request<Reflexion>(`/objects/${id}/reflexions`, 'POST', { content, ...(parent_id ? { parent_id } : {}) }),
  reactReflexion: (id: number, type: ThreadReactionType | null) =>
    request<ReflexionReactions>(`/reflexions/${id}/react`, 'POST', { type }),
  saveObject: (id: number, saved: boolean) =>
    request<{ is_saved: boolean }>(`/objects/${id}/save`, 'POST', { saved }),
  getLibrary: (section: LibrarySection, offset = 0) =>
    request<LibraryPage>(
      `/me/library?${new URLSearchParams({ section, limit: '20', offset: String(offset) })}`,
    ),
  react: (id: number, type: ReactionType | null) =>
    request<{ reactions: Observation['reactions']; my_reaction: ReactionType | null }>(
      `/objects/${id}/react`,
      'POST',
      { type },
    ),
  getReflection: (id: number) => request<ReflectionStats>(`/users/${id}/reflection`),
  getUserProfile: (id: number) => request<PublicProfile>(`/users/${id}/profile`),
  getUserReflexions: (id: number) => request<ProfileReflexion[]>(`/users/${id}/reflexions`),
  getUserObjects: (id: number) => request<Observation[]>(`/users/${id}/objects`),
  getAchievements: (id: number) => request<Achievements>(`/users/${id}/achievements`),
  getInterlocutors: (id: number) => request<User[]>(`/users/${id}/interlocutors`),
  getIncomingDialogRequests: () => request<DialogRequest[]>('/dialog-requests/incoming'),
  sendDialogRequest: (targetUserId: number) =>
    request<{ id: number; message: string }>('/dialog-requests', 'POST', { targetUserId }),
  acceptDialogRequest: (id: number) => request<{ message: string }>(`/dialog-requests/${id}/accept`, 'POST'),
  rejectDialogRequest: (id: number) => request<{ message: string }>(`/dialog-requests/${id}/reject`, 'POST'),
  getMessages: (id: number) => request<Message[]>(`/messages/${id}`),
  sendMessage: (toUserId: number, content: string) =>
    request<Message>('/messages', 'POST', { toUserId, content }),
  getDailyPrompt: () => request<DailyPrompt>('/daily-prompt'),
  getPhilosophyNews: () => request<import('../../shared/news').PhilosophyNews>('/philosophy-news'),
  getTopicSuggestion: () =>
    request<import('../../shared/chronicles').TopicSuggestionWindow>('/me/topic-suggestion'),
  suggestTopic: (topic: ChronicleTopic) =>
    request<{ ok: true }>('/chronicles/topic-suggestions', 'POST', topic),
};

export const adminApi = {
  access: () => request<import('../../shared/admin').AdminAccess>('/admin/access'),
  unlock: (password: string) =>
    request<import('../../shared/admin').AdminAccess>('/admin/unlock', 'POST', { password }),
  lock: () => request<import('../../shared/admin').AdminAccess>('/admin/lock', 'POST'),
  get: <T>(path: string) => request<T>('/admin' + path),
  change: <T = { ok: true }>(path: string, method: 'PATCH' | 'PUT' | 'DELETE', body: unknown) =>
    request<T>('/admin' + path, method, body),
};
