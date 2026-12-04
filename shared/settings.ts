import type { AppearanceSettings, PrivacySettings, ThemeId } from './types.js';
export const themeLabels: Record<ThemeId, string> = {
  sage: 'Шалфей',
  carmine: 'Кармин',
  violet: 'Ночная сирень',
  sand: 'Песок',
  north: 'Север',
  forest: 'Тёмный лес',
  chalk: 'Мел',
  graphite: 'Графит',
  agora: 'Агора',
  lyceum: 'Ликей',
};
export const themeGroups = [
  { label: 'Светлые', ids: ['sage', 'sand', 'north', 'chalk'] },
  { label: 'Тёмные', ids: ['carmine', 'violet', 'forest', 'graphite'] },
  { label: 'Авторские', ids: ['agora', 'lyceum'] },
] as const;

export const defaultAppearance: Readonly<AppearanceSettings> = Object.freeze({
  theme: 'sage',
  font: 'author',
  pattern: 'none',
  weight: 0,
  textSize: 0,
  headingSize: 0,
  interfaceSize: 0,
});
export const defaultPrivacy: Readonly<PrivacySettings> = Object.freeze({
  showPersonalInfo: true,
  showAchievements: true,
  showReflexions: true,
  showInterlocutors: true,
  allowInvitations: true,
  incomingDailyLimit: 10,
});
