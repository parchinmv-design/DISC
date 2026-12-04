import type { AppearanceSettings, PrivacySettings } from '../../shared/types.js';
import type { Database } from './db.js';
import { assertAllowed } from './access.js';

export interface AccountRecord {
  is_owner?: boolean | number;
  id: number;
  username: string;
  password: string;
  role: string;
  created_at: string;
  email: string | null;
  bio: string;
  username_changed_at: string | null;
  philosophy: string;
  gender: 'male' | 'female' | null;
  interests: string[];
  avatar_version: string | null;
}
type ProfileDetails = Pick<AccountRecord, 'philosophy' | 'gender' | 'interests'>;
type StoredAccount = Omit<AccountRecord, 'interests'> & { interests: string };
function accountRecord(row: StoredAccount | undefined): AccountRecord | undefined {
  return row ? { ...row, interests: JSON.parse(row.interests) as string[] } : undefined;
}
export interface AccountStore {
  findById(id: number): Promise<AccountRecord | undefined>;
  findByEmail(email: string): Promise<AccountRecord | undefined>;
  findLegacyName(username: string): Promise<AccountRecord | undefined>;
  create(username: string, email: string, hash: string, createdAt: string): Promise<number>;
  updateProfile(
    id: number,
    before: string,
    username: string,
    bio: string,
    renamed: boolean,
    now: string,
    cutoff: string,
    details: ProfileDetails,
  ): Promise<boolean>;
  bindEmail(id: number, email: string, hash: string): Promise<boolean>;
}
const accountColumns =
  'id, username, password, role, created_at, email, bio, username_changed_at, philosophy, gender, interests, avatar_version, EXISTS(SELECT 1 FROM site_owner WHERE user_id=users.id) AS is_owner';
export class DatabaseAccountStore implements AccountStore {
  constructor(private readonly db: Database) {}
  async findById(id: number) {
    return accountRecord(
      await this.db.get<StoredAccount>(`SELECT ${accountColumns} FROM users WHERE id = ?`, [id]),
    );
  }
  async findByEmail(email: string) {
    return accountRecord(
      await this.db.get<StoredAccount>(`SELECT ${accountColumns} FROM users WHERE lower(email) = lower(?)`, [
        email,
      ]),
    );
  }
  async findLegacyName(username: string) {
    return accountRecord(
      await this.db.get<StoredAccount>(
        `SELECT ${accountColumns} FROM users WHERE username = ? AND email IS NULL`,
        [username],
      ),
    );
  }
  async create(username: string, email: string, hash: string, createdAt: string) {
    return (
      await this.db.run('INSERT INTO users (username,email,password,created_at) VALUES (?,?,?,?)', [
        username,
        email,
        hash,
        createdAt,
      ])
    ).lastID;
  }
  async updateProfile(
    id: number,
    before: string,
    username: string,
    bio: string,
    renamed: boolean,
    now: string,
    cutoff: string,
    details: ProfileDetails,
  ) {
    const result = await this.db.run(
      `UPDATE users SET username = ?, bio = ?, philosophy = ?, gender = ?, interests = ?,
      username_changed_at = CASE WHEN ? = 1 THEN ? ELSE username_changed_at END
      WHERE id = ? AND username = ? AND (? = 0 OR ${this.db.timestamp('COALESCE(username_changed_at,created_at)')} <= ${this.db.timestamp('?')})`,
      [
        username,
        bio,
        details.philosophy,
        details.gender,
        JSON.stringify(details.interests),
        Number(renamed),
        now,
        id,
        before,
        Number(renamed),
        cutoff,
      ],
    );
    return result.changes === 1;
  }
  async bindEmail(id: number, email: string, hash: string) {
    return (
      (
        await this.db.run('UPDATE users SET email = ? WHERE id = ? AND email IS NULL AND password = ?', [
          email,
          id,
          hash,
        ])
      ).changes === 1
    );
  }
}

export interface StoredSettings {
  version: number;
  appearance: Partial<AppearanceSettings>;
  privacy: Partial<PrivacySettings>;
}
export interface SettingsStore {
  read(userId: number): Promise<StoredSettings | undefined>;
  compareAndSwap(
    userId: number,
    expectedVersion: number,
    appearance: AppearanceSettings,
    privacy: PrivacySettings,
  ): Promise<boolean>;
  receivedCount(userId: number, start: string, end: string): Promise<number>;
}
export class DatabaseSettingsStore implements SettingsStore {
  constructor(private readonly db: Database) {}
  async read(userId: number): Promise<StoredSettings | undefined> {
    const row = await this.db.get<{ version: number; appearance: string; privacy: string }>(
      'SELECT version,appearance,privacy FROM user_settings WHERE user_id = ?',
      [userId],
    );
    return row
      ? { version: row.version, appearance: JSON.parse(row.appearance), privacy: JSON.parse(row.privacy) }
      : undefined;
  }
  async compareAndSwap(
    userId: number,
    version: number,
    appearance: AppearanceSettings,
    privacy: PrivacySettings,
  ) {
    const data = [JSON.stringify(appearance), JSON.stringify(privacy)];
    const result =
      version === 0
        ? await this.db.run(
            `INSERT INTO user_settings (user_id,appearance,privacy,version)
          SELECT ?,?,?,1 WHERE NOT EXISTS (SELECT 1 FROM user_settings WHERE user_id = ?) ON CONFLICT(user_id) DO NOTHING`,
            [userId, data[0]!, data[1]!, userId],
          )
        : await this.db.run(
            'UPDATE user_settings SET appearance = ?, privacy = ?, version = version + 1 WHERE user_id = ? AND version = ?',
            [...(data as [string, string]), userId, version],
          );
    return result.changes === 1;
  }
  async receivedCount(userId: number, start: string, end: string) {
    return (await this.db.get<{ total: number }>(
      `SELECT COUNT(*) AS total FROM dialog_requests
      WHERE to_user_id = ? AND ${this.db.timestamp('created_at')} >= ${this.db.timestamp('?')} AND ${this.db.timestamp('created_at')} < ${this.db.timestamp('?')}`,
      [userId, start, end],
    ))!.total;
  }
}

export interface InvitationStore {
  relationship(viewerId: number, targetId: number): Promise<'pending' | 'accepted' | 'none'>;
  createWithinPolicy(
    from: number,
    to: number,
    createdAt: string,
    start: string,
    end: string,
  ): Promise<number | null>;
}
export class DatabaseInvitationStore implements InvitationStore {
  constructor(private readonly db: Database) {}
  async relationship(viewerId: number, targetId: number) {
    const row = await this.db.get<{ status: 'pending' | 'accepted' }>(
      `SELECT status FROM dialog_requests WHERE
      ((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?)) AND status IN ('pending','accepted')
      ORDER BY CASE status WHEN 'accepted' THEN 0 ELSE 1 END LIMIT 1`,
      [viewerId, targetId, targetId, viewerId],
    );
    return row?.status ?? 'none';
  }
  async createWithinPolicy(from: number, to: number, createdAt: string, start: string, end: string) {
    if (this.db.dialect === 'postgres')
      return this.db.transaction(async () => {
        await assertAllowed(this.db, from, Date.parse(createdAt));
        const row = await this.db.get<{ privacy: string }>(
          'SELECT privacy FROM user_settings WHERE user_id=?',
          [to],
        );
        const privacy = row ? JSON.parse(row.privacy) : {};
        const count = await new DatabaseSettingsStore(this.db).receivedCount(to, start, end);
        if (
          privacy.allowInvitations === false ||
          count >= (privacy.incomingDailyLimit ?? 10) ||
          (await this.relationship(from, to)) !== 'none'
        )
          return null;
        return (
          await this.db.run('INSERT INTO dialog_requests(from_user_id,to_user_id,created_at) VALUES(?,?,?)', [
            from,
            to,
            createdAt,
          ])
        ).lastID;
      });
    // One INSERT...SELECT is atomic across SQLite connections, including the count and duplicate guard.
    const result = await this.db.run(
      `INSERT INTO dialog_requests (from_user_id,to_user_id,created_at)
      SELECT ?,?,? WHERE
      NOT EXISTS (SELECT 1 FROM user_restrictions WHERE user_id=? AND kind='blocked' AND (expires_at IS NULL OR expires_at>?))
      AND
      COALESCE((SELECT json_extract(privacy,'$.allowInvitations') FROM user_settings WHERE user_id = ?),1) = 1
      AND (SELECT COUNT(*) FROM dialog_requests WHERE to_user_id = ? AND julianday(created_at) >= julianday(?) AND julianday(created_at) < julianday(?))
        < COALESCE((SELECT json_extract(privacy,'$.incomingDailyLimit') FROM user_settings WHERE user_id = ?),10)
      AND NOT EXISTS (SELECT 1 FROM dialog_requests WHERE
        ((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?)) AND status IN ('pending','accepted'))`,
      [from, to, createdAt, from, Date.parse(createdAt), to, to, start, end, to, from, to, to, from],
    );
    return result.changes === 1 ? result.lastID : null;
  }
}
