import type { Database } from './db.js';
import { HttpError } from './http.js';

export interface Restriction {
  kind: 'blocked' | 'publishing';
  reason: string;
  expires_at: number | null;
}
export async function isOwner(db: Database, userId: number): Promise<boolean> {
  return Boolean(await db.get('SELECT 1 FROM site_owner WHERE user_id=?', [userId]));
}
export async function requireOwner(db: Database, userId: number) {
  if (!(await isOwner(db, userId)))
    throw new HttpError(403, 'Доступ только владельцу сайта.', 'OWNER_REQUIRED');
}
export async function restriction(db: Database, userId: number, now: number) {
  return db.get<Restriction>(
    'SELECT kind,reason,expires_at FROM user_restrictions WHERE user_id=? AND (expires_at IS NULL OR expires_at>?)',
    [userId, now],
  );
}
export async function assertAllowed(db: Database, userId: number, now: number, publishing = false) {
  const limit = await restriction(db, userId, now);
  if (limit && (limit.kind === 'blocked' || publishing))
    throw new HttpError(
      403,
      limit.kind === 'blocked' ? 'Аккаунт заблокирован.' : 'Публикации временно ограничены.',
      limit.kind === 'blocked' ? 'ACCOUNT_BLOCKED' : 'PUBLISHING_RESTRICTED',
      {
        reason: limit.reason,
        until: limit.expires_at === null ? null : new Date(limit.expires_at).toISOString(),
      },
    );
}
