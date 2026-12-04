import type { InvitationStore } from './account-store.js';
import type { SettingsService } from './settings.js';
import { utcDay } from './settings.js';
import { HttpError } from './http.js';
export class InvitationService {
  constructor(
    private readonly store: InvitationStore,
    private readonly settings: SettingsService,
    private readonly now: () => number = Date.now,
  ) {}
  relationship(viewerId: number, targetId: number) {
    return this.store.relationship(viewerId, targetId);
  }
  async availability(targetId: number) {
    const [privacy, usage] = await Promise.all([
      this.settings.privacy(targetId),
      this.settings.usage(targetId),
    ]);
    const reason = !privacy.allowInvitations
      ? 'disabled'
      : usage.receivedToday >= privacy.incomingDailyLimit
        ? 'limit'
        : null;
    return { allowed: reason === null, reason, resetsAt: usage.resetsAt } as const;
  }
  async create(from: number, to: number) {
    const now = this.now();
    const day = utcDay(now);
    const created = await this.store.createWithinPolicy(
      from,
      to,
      new Date(now).toISOString(),
      day.start,
      day.end,
    );
    if (created !== null) return created;
    if ((await this.store.relationship(from, to)) !== 'none')
      throw new HttpError(409, 'Запрос уже отправлен или диалог уже открыт.', 'INVITATION_EXISTS');
    const availability = await this.availability(to);
    if (availability.reason === 'disabled')
      throw new HttpError(403, 'Пользователь отключил новые приглашения.', 'INVITATIONS_DISABLED');
    throw new HttpError(
      429,
      'Пользователь уже получил допустимое количество приглашений за сутки. Попробуйте после сброса лимита.',
      'INVITATION_LIMIT',
      { resetsAt: availability.resetsAt },
    );
  }
}
