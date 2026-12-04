import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Database } from './db.js';
import type { AccountService } from './accounts.js';
import type { VerificationMailer } from './mail.js';
import type { RegistrationChallenge } from '../../shared/types.js';
import { HttpError } from './http.js';

interface Pending {
  id: string;
  email: string;
  username: string;
  password_hash: string;
  code_hash: string;
  created_at: number;
  expires_at: number;
  sent_at: number;
  attempts: number;
  sends: number;
  window_starts_at: number;
  user_id: number | null;
}
const lifetime = 10 * 60_000;
const cooldown = 60_000;
const hour = 60 * 60_000;
export class RegistrationService {
  constructor(
    private readonly db: Database,
    private readonly accounts: AccountService,
    private readonly secret: string,
    private readonly mailer: VerificationMailer | undefined,
    private readonly now: () => number = Date.now,
  ) {}
  private digest(id: string, code: string) {
    return createHmac('sha256', this.secret).update(`registration:${id}:${code}`).digest('hex');
  }
  private view(row: Pending): RegistrationChallenge {
    return {
      verificationRequired: true,
      challengeId: row.id,
      expiresAt: new Date(row.expires_at).toISOString(),
      resendAt: new Date(row.sent_at + cooldown).toISOString(),
    };
  }
  private unavailable(): never {
    throw new HttpError(503, 'Отправка писем временно недоступна. Попробуйте позже.', 'MAIL_UNAVAILABLE');
  }
  async start(email: string, username: string, password: string) {
    if (!this.mailer) this.unavailable();
    const hash = await bcrypt.hash(password, 12);
    return this.issue(email, username, hash, null);
  }
  async startBinding(userId: number, email: string, password: string) {
    if (!this.mailer) this.unavailable();
    const hash = await this.accounts.emailBindingHash(userId, password);
    return this.issue(email, (await this.accounts.get(userId)).username, hash, userId);
  }
  private async issue(email: string, username: string, hash: string, userId: number | null) {
    const code = String(randomInt(100000, 1000000));
    const row = await this.db.transaction(async () => {
      const now = this.now();
      await this.db.run('DELETE FROM registration_challenges WHERE expires_at < ?', [now - hour]);
      if (
        await this.db.get(
          userId === null
            ? 'SELECT id FROM users WHERE lower(email)=lower(?) OR username=?'
            : 'SELECT id FROM users WHERE lower(email)=lower(?) AND id<>?',
          [email, userId === null ? username : userId],
        )
      )
        throw new HttpError(409, 'Почта или имя уже используются.', 'ACCOUNT_TAKEN');
      const existing = await this.db.get<Pending>('SELECT * FROM registration_challenges WHERE email=?', [
        email,
      ]);
      this.checkSending(existing);
      const record: Pending = {
        id: randomUUID(),
        email,
        username,
        password_hash: hash,
        code_hash: '',
        created_at: now,
        expires_at: now + lifetime,
        sent_at: now,
        attempts: 0,
        sends: existing && now - existing.window_starts_at < hour ? existing.sends + 1 : 1,
        window_starts_at:
          existing && now - existing.window_starts_at < hour ? existing.window_starts_at : now,
        user_id: userId,
      };
      record.code_hash = this.digest(record.id, code);
      await this.db.run('DELETE FROM registration_challenges WHERE email=?', [email]);
      await this.db.run(
        `INSERT INTO registration_challenges
        (id,email,username,password_hash,code_hash,created_at,expires_at,sent_at,attempts,sends,window_starts_at,user_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          record.id,
          record.email,
          record.username,
          record.password_hash,
          record.code_hash,
          record.created_at,
          record.expires_at,
          record.sent_at,
          record.attempts,
          record.sends,
          record.window_starts_at,
          record.user_id,
        ],
      );
      return record;
    });
    await this.deliver(row, code);
    return this.view(row);
  }
  private checkSending(row: Pending | undefined) {
    if (!row) return;
    const now = this.now();
    const retryAt =
      row.sends >= 5 && now - row.window_starts_at < hour
        ? row.window_starts_at + hour
        : row.sent_at + cooldown;
    if (now < retryAt)
      throw new HttpError(429, 'Подождите перед повторной отправкой.', 'CODE_COOLDOWN', {
        resendAt: new Date(retryAt).toISOString(),
      });
  }
  private async deliver(row: Pending, code: string) {
    try {
      await this.mailer!.sendCode(row.email, code);
    } catch {
      // Keep rate-limit history, invalidate this code, and never log email/password/code/SMTP errors.
      await this.db.run('UPDATE registration_challenges SET code_hash=? WHERE id=? AND code_hash=?', [
        '',
        row.id,
        row.code_hash,
      ]);
      this.unavailable();
    }
  }
  async resend(id: string) {
    if (!this.mailer) this.unavailable();
    const code = String(randomInt(100000, 1000000));
    const row = await this.db.transaction(async () => {
      const row = await this.db.get<Pending>('SELECT * FROM registration_challenges WHERE id=?', [id]);
      if (!row) throw new HttpError(410, 'Начните регистрацию заново.', 'CODE_EXPIRED');
      this.checkSending(row);
      const now = this.now();
      row.sends = now - row.window_starts_at < hour ? row.sends + 1 : 1;
      if (now - row.window_starts_at >= hour) row.window_starts_at = now;
      row.sent_at = now;
      row.expires_at = now + lifetime;
      row.attempts = 0;
      row.code_hash = this.digest(row.id, code);
      await this.db.run(
        `UPDATE registration_challenges SET code_hash=?,sent_at=?,expires_at=?,attempts=0,sends=?,window_starts_at=? WHERE id=?`,
        [row.code_hash, row.sent_at, row.expires_at, row.sends, row.window_starts_at, id],
      );
      return row;
    });
    await this.deliver(row, code);
    return this.view(row);
  }
  async verify(id: string, code: string, ownerId?: number) {
    const result = await this.db.transaction(async () => {
      const row = await this.db.get<Pending>('SELECT * FROM registration_challenges WHERE id=?', [id]);
      if (!row || this.now() >= row.expires_at)
        return new HttpError(410, 'Срок действия кода истёк. Запросите новый.', 'CODE_EXPIRED');
      if (
        (row.user_id !== null && row.user_id !== ownerId) ||
        (ownerId !== undefined && row.user_id !== ownerId)
      )
        return new HttpError(403, 'Код относится к другому действию или аккаунту.', 'CODE_OWNER');
      if (row.attempts >= 5)
        return new HttpError(429, 'Лимит попыток исчерпан. Запросите новый код.', 'CODE_ATTEMPTS');
      const expected = Buffer.from(row.code_hash, 'hex');
      const actual = Buffer.from(this.digest(id, code), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        await this.db.run('UPDATE registration_challenges SET attempts=attempts+1 WHERE id=?', [id]);
        return new HttpError(400, 'Неверный код подтверждения.', 'INVALID_CODE');
      }
      const user =
        row.user_id === null
          ? await this.accounts.registerHash(row.username, row.email, row.password_hash)
          : await this.accounts.bindEmailHash(row.user_id, row.email, row.password_hash);
      await this.db.run('UPDATE users SET email_verified_at=? WHERE id=?', [
        new Date(this.now()).toISOString(),
        user.id,
      ]);
      await this.db.run('DELETE FROM registration_challenges WHERE id=?', [id]);
      return user;
    });
    if (result instanceof HttpError) throw result;
    return result;
  }
}
