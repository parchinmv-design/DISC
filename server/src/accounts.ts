import bcrypt from 'bcryptjs';
import type { AccountUser, ProfilePatch } from '../../shared/types.js';
import type { AccountRecord, AccountStore } from './account-store.js';
import { HttpError, content } from './http.js';
import { avatarUrl } from './avatar-url.js';

const month = 30 * 24 * 60 * 60 * 1000;
const dummyHash = '$2a$10$C6UzMDM.H6dfI/f/IKcEe.2IgfhrP0WnP3dcV1wHG3cHU7nkYVQSq';
const iso = (value: string) => (value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
const nextChange = (row: AccountRecord) =>
  new Date(Date.parse(iso(row.username_changed_at ?? row.created_at)) + month).toISOString();
export function accountView(row: AccountRecord): AccountUser {
  return {
    id: row.id,
    is_owner: Boolean(row.is_owner),
    username: row.username,
    role: row.role,
    created_at: row.created_at,
    email: row.email,
    bio: row.bio,
    username_changed_at: row.username_changed_at,
    next_username_change_at: nextChange(row),
    philosophy: row.philosophy,
    gender: row.gender,
    interests: row.interests,
    avatar_url: avatarUrl(row.id, row.avatar_version),
  };
}
function conflict(error: unknown): never {
  if ((error as { code?: string }).code === '23505') {
    if (String((error as { constraint?: string }).constraint).includes('email'))
      throw new HttpError(409, 'Эта почта уже используется.', 'EMAIL_TAKEN');
    throw new HttpError(409, 'Это имя уже занято.', 'USERNAME_TAKEN');
  }
  if ((error as { code?: string }).code?.startsWith('SQLITE_CONSTRAINT')) {
    if (String(error).includes('users.email'))
      throw new HttpError(409, 'Эта почта уже используется.', 'EMAIL_TAKEN');
    throw new HttpError(409, 'Это имя уже занято.', 'USERNAME_TAKEN');
  }
  throw error;
}
export class AccountService {
  constructor(
    private readonly store: AccountStore,
    private readonly now: () => number = Date.now,
  ) {}
  async get(userId: number): Promise<AccountUser> {
    const row = await this.store.findById(userId);
    if (!row) throw new HttpError(404, 'Пользователь не найден.');
    return accountView(row);
  }
  async register(username: string, email: string, password: string) {
    const hash = await bcrypt.hash(password, 12);
    return this.registerHash(username, email, hash);
  }
  async registerHash(username: string, email: string, hash: string) {
    try {
      return this.get(await this.store.create(username, email, hash, new Date(this.now()).toISOString()));
    } catch (error) {
      return conflict(error);
    }
  }
  async login(identity: { email: string } | { username: string }, password: string) {
    let row: AccountRecord | undefined;
    if ('email' in identity) row = await this.store.findByEmail(identity.email);
    else {
      row = await this.store.findLegacyName(identity.username);
      if (!row && identity.username !== identity.username.trim())
        row = await this.store.findLegacyName(identity.username.trim());
    }
    const valid = await bcrypt.compare(password, row?.password ?? dummyHash);
    if (!row || !valid) throw new HttpError(401, 'Неверная почта, имя или пароль.', 'INVALID_CREDENTIALS');
    return accountView(row);
  }
  async updateProfile(userId: number, input: ProfilePatch) {
    const row = await this.store.findById(userId);
    if (!row) throw new HttpError(404, 'Пользователь не найден.');
    // Keep an unchanged legacy name exact before normalizing a requested rename.
    const username =
      input.username === undefined || input.username === row.username
        ? row.username
        : content(30).min(3).parse(input.username);
    const renamed = username !== row.username;
    const now = this.now();
    const deadline = nextChange(row);
    if (renamed && now < Date.parse(deadline))
      throw new HttpError(403, 'Имя можно менять раз в 30 дней.', 'USERNAME_COOLDOWN', {
        nextUsernameChangeAt: deadline,
      });
    try {
      const saved = await this.store.updateProfile(
        userId,
        row.username,
        username,
        input.bio ?? row.bio,
        renamed,
        new Date(now).toISOString(),
        new Date(now - month).toISOString(),
        {
          philosophy: input.philosophy ?? row.philosophy,
          gender: input.gender === undefined ? row.gender : input.gender,
          interests: input.interests ?? row.interests,
        },
      );
      if (!saved) {
        const fresh = await this.get(userId);
        throw new HttpError(
          403,
          'Имя уже изменено. Следующая смена доступна через 30 дней.',
          'USERNAME_COOLDOWN',
          { nextUsernameChangeAt: fresh.next_username_change_at },
        );
      }
      return this.get(userId);
    } catch (error) {
      return conflict(error);
    }
  }
  async bindEmail(userId: number, email: string, password: string) {
    return this.bindEmailHash(userId, email, await this.emailBindingHash(userId, password));
  }
  async emailBindingHash(userId: number, password: string) {
    const row = await this.store.findById(userId);
    if (!row) throw new HttpError(404, 'Пользователь не найден.');
    if (row.email !== null)
      throw new HttpError(409, 'Почта уже привязана к аккаунту.', 'EMAIL_ALREADY_BOUND');
    if (!(await bcrypt.compare(password, row.password)))
      throw new HttpError(401, 'Неверный текущий пароль.', 'INVALID_PASSWORD');
    return row.password;
  }
  async bindEmailHash(userId: number, email: string, hash: string) {
    try {
      if (!(await this.store.bindEmail(userId, email, hash)))
        throw new HttpError(409, 'Данные аккаунта изменились. Обновите страницу.', 'ACCOUNT_CONFLICT');
      return this.get(userId);
    } catch (error) {
      return conflict(error);
    }
  }
}
