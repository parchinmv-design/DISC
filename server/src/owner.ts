import type { Database } from './db.js';
import { audit } from './admin-auth.js';

/** Server-only bootstrap, never exposed by HTTP. Identity is pinned independently of a mutable name. */
export async function grantOwner(
  db: Database,
  userId: number,
  expectedName: string,
  expectedCreatedAt?: string,
) {
  return db.transaction(async () => {
    const user = await db.get<{
      id: number;
      username: string;
      created_at: string;
      email_verified_at: string | null;
    }>('SELECT id,username,created_at,email_verified_at FROM users WHERE id=?', [userId]);
    if (
      !user ||
      user.username !== expectedName ||
      (expectedCreatedAt && user.created_at !== expectedCreatedAt)
    )
      throw new Error('Аккаунт не совпадает с ожидаемыми ID, именем или датой создания.');
    if (!user.email_verified_at) throw new Error('Сначала подтвердите почту аккаунта владельца.');
    if (await db.get('SELECT 1 FROM chronicle_program WHERE publisher_id=?', [userId]))
      throw new Error('Системный аккаунт не может быть владельцем.');
    const owner = await db.get<{ user_id: number }>('SELECT user_id FROM site_owner WHERE id=1');
    if (owner && owner.user_id !== userId)
      throw new Error('Владелец уже назначен. Автоматическая замена запрещена.');
    if (!owner) {
      await db.run('INSERT INTO site_owner(id,user_id) VALUES(1,?)', [userId]);
      await db.run('DELETE FROM user_restrictions WHERE user_id=?', [userId]);
      await audit(db, userId, 'owner.grant', 'user', userId, Date.now());
    }
    return { id: user.id, username: user.username };
  });
}
