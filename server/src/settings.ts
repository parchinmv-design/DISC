import { z } from 'zod';
import {
  fontIds,
  patternIds,
  themeIds,
  type PrivacySettings,
  type SettingsPatch,
  type UserSettings,
} from '../../shared/types.js';
import { defaultAppearance, defaultPrivacy } from '../../shared/settings.js';
import type { SettingsStore } from './account-store.js';
import { HttpError } from './http.js';

const slider = z.number().int().min(-100).max(100);
const appearanceSchema = z
  .object({
    theme: z.enum(themeIds),
    font: z.enum(fontIds),
    pattern: z.enum(patternIds),
    weight: slider,
    textSize: slider,
    headingSize: slider,
    interfaceSize: slider,
  })
  .strict();
const privacySchema = z
  .object({
    showPersonalInfo: z.boolean(),
    showAchievements: z.boolean(),
    showReflexions: z.boolean(),
    showInterlocutors: z.boolean(),
    allowInvitations: z.boolean(),
    incomingDailyLimit: z.number().int().min(1).max(50),
  })
  .strict();
export const settingsPatchSchema = z
  .object({
    version: z.number().int().min(0),
    appearance: appearanceSchema.partial().optional(),
    privacy: privacySchema.partial().optional(),
  })
  .strict()
  .refine((input) => input.appearance !== undefined || input.privacy !== undefined);
export function utcDay(now: number) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return { start: start.toISOString(), end: new Date(start.getTime() + 86_400_000).toISOString() };
}
export class SettingsService {
  constructor(
    private readonly store: SettingsStore,
    private readonly now: () => number = Date.now,
  ) {}
  async get(userId: number): Promise<UserSettings> {
    const [row, invitationUsage] = await Promise.all([this.store.read(userId), this.usage(userId)]);
    return {
      version: row?.version ?? 0,
      appearance: { ...defaultAppearance, ...row?.appearance },
      privacy: { ...defaultPrivacy, ...row?.privacy },
      invitationUsage,
    };
  }
  async privacy(userId: number): Promise<PrivacySettings> {
    return { ...defaultPrivacy, ...(await this.store.read(userId))?.privacy };
  }
  async usage(userId: number) {
    const day = utcDay(this.now());
    return { receivedToday: await this.store.receivedCount(userId, day.start, day.end), resetsAt: day.end };
  }
  async update(userId: number, input: SettingsPatch) {
    const current = await this.get(userId);
    if (current.version !== input.version) throw this.conflict();
    if (
      !(await this.store.compareAndSwap(
        userId,
        input.version,
        { ...current.appearance, ...input.appearance },
        { ...current.privacy, ...input.privacy },
      ))
    )
      throw this.conflict();
    return this.get(userId);
  }
  private conflict() {
    return new HttpError(
      409,
      'Настройки изменились в другой вкладке. Загрузите актуальные значения перед сохранением.',
      'SETTINGS_CONFLICT',
    );
  }
}
