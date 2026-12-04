import { mkdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Database } from './db.js';
import { chronicleSchema } from './chronicle-schema.js';
import { verificationSchema, emailBindingSchema } from './postgres-schema.js';
import { adminSchema } from './admin-schema.js';
import { communitySchema } from './community-schema.js';

/** VACUUM INTO is a consistent SQLite snapshot, including committed WAL pages. */
export async function migrateDatabase(db: Database, path: string, baseSchema: string): Promise<void> {
  const version = (await db.get<{ user_version: number }>('PRAGMA user_version'))!.user_version;
  if (version > 8) throw new Error('Версия базы новее приложения. Используйте подходящую версию CSID.');
  if (version === 8) return;
  const existing = await db.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'");
  if (existing && path !== ':memory:') {
    const directory = join(dirname(path), 'backups');
    await mkdir(directory, { recursive: true });
    const snapshot = join(directory, `${basename(path)}.before-v${version + 1}-${randomUUID()}.db`);
    await db.run('VACUUM INTO ?', [snapshot]);
  }
  await db.exec('BEGIN IMMEDIATE');
  try {
    // Recheck under the write lock in case another process has just migrated it.
    const current = (await db.get<{ user_version: number }>('PRAGMA user_version'))!.user_version;
    if (current === 0) {
      await db.exec(baseSchema);
      await db.exec(`
        ALTER TABLE users ADD COLUMN email TEXT COLLATE NOCASE;
        ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
        ALTER TABLE users ADD COLUMN username_changed_at TEXT;
        CREATE UNIQUE INDEX idx_users_email ON users(email) WHERE email IS NOT NULL;
        CREATE TABLE user_settings (
          user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          appearance TEXT NOT NULL DEFAULT '{}', privacy TEXT NOT NULL DEFAULT '{}',
          version INTEGER NOT NULL CHECK(version > 0)
        );
        CREATE INDEX idx_invitation_daily ON dialog_requests(to_user_id, created_at);
        PRAGMA user_version = 1;
      `);
    }
    if (current < 2) {
      await db.exec(`
        ALTER TABLE users ADD COLUMN philosophy TEXT NOT NULL DEFAULT '';
        ALTER TABLE users ADD COLUMN gender TEXT CHECK(gender IS NULL OR gender IN ('male','female'));
        ALTER TABLE users ADD COLUMN interests TEXT NOT NULL DEFAULT '[]';
        ALTER TABLE reflexions ADD COLUMN parent_id INTEGER REFERENCES reflexions(id);
        CREATE INDEX idx_reflexions_parent ON reflexions(parent_id);
        CREATE TABLE reflexion_reactions (
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          reflexion_id INTEGER NOT NULL REFERENCES reflexions(id) ON DELETE CASCADE,
          type TEXT NOT NULL CHECK(type IN ('aware','chaotic')),
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id,reflexion_id)
        );
        CREATE INDEX idx_reflexion_reactions_target ON reflexion_reactions(reflexion_id);
        CREATE TABLE saved_objects (
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          object_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id,object_id)
        );
        PRAGMA user_version = 2;
      `);
    }
    if (current < 3) {
      await db.exec(`
        ALTER TABLE users ADD COLUMN avatar_data BLOB;
        ALTER TABLE users ADD COLUMN avatar_version TEXT;
        PRAGMA user_version = 3;
      `);
    }
    if (current < 4) {
      await db.exec(chronicleSchema);
      await db.exec('PRAGMA user_version = 4');
    }
    if (current < 5) {
      await db.exec(verificationSchema);
      await db.exec('PRAGMA user_version = 5');
    }
    if (current < 6) {
      await db.exec(emailBindingSchema);
      await db.exec('PRAGMA user_version = 6');
    }
    if (current < 7) {
      await db.exec(adminSchema);
      await db.exec('PRAGMA user_version = 7');
    }
    if (current < 8) {
      await db.exec(communitySchema);
      await db.exec('PRAGMA user_version = 8');
    }
    await db.exec('COMMIT');
  } catch (error) {
    await db.exec('ROLLBACK');
    throw error;
  }
}
