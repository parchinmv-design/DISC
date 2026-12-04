import assert from 'node:assert/strict';
import test from 'node:test';
import sqlite3 from 'sqlite3';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Database } from '../src/db.js';

test('version one upgrades with profile defaults and preserves existing settings, content and a readable snapshot', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-v1-community-'));
  const path = join(directory, 'version-one.db');
  const legacy = new sqlite3.Database(path);
  let db: Database | undefined;
  try {
    await new Promise<void>((resolve, reject) =>
      legacy.exec(
        `
      CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT,created_at TEXT,email TEXT,bio TEXT NOT NULL DEFAULT '',username_changed_at TEXT);
      CREATE TABLE objects(id INTEGER PRIMARY KEY,author_id INTEGER,title TEXT);
      CREATE TABLE reflexions(id INTEGER PRIMARY KEY,object_id INTEGER,author_id INTEGER,content TEXT,created_at TEXT);
      CREATE TABLE user_settings(user_id INTEGER PRIMARY KEY,appearance TEXT,privacy TEXT,version INTEGER);
      INSERT INTO users VALUES(7,'Философ','hash','newcomer','2026-01-01','private@example.test','Сохранённое описание',NULL);
      INSERT INTO objects VALUES(11,7,'Существующий пост');
      INSERT INTO reflexions VALUES(21,11,7,'Существующий ответ','2026-01-02');
      INSERT INTO user_settings VALUES(7,'{"theme":"forest"}','{"showPersonalInfo":false}',8);
      PRAGMA user_version=1;
    `,
        (error) => (error ? reject(error) : resolve()),
      ),
    );
    db = await Database.open(path);
    assert.equal((await db.get<{ user_version: number }>('PRAGMA user_version'))!.user_version, 8);
    assert.deepEqual(await db.get('SELECT id,bio,philosophy,gender,interests FROM users WHERE id=7'), {
      id: 7,
      bio: 'Сохранённое описание',
      philosophy: '',
      gender: null,
      interests: '[]',
    });
    assert.equal(
      (await db.get<{ parent_id: null }>('SELECT parent_id FROM reflexions WHERE id=21'))!.parent_id,
      null,
    );
    assert.deepEqual(await db.get('SELECT appearance,privacy,version FROM user_settings WHERE user_id=7'), {
      appearance: '{"theme":"forest"}',
      privacy: '{"showPersonalInfo":false}',
      version: 8,
    });
    const backups = await readdir(join(directory, 'backups'));
    assert.equal(backups.length, 1);
    assert.match(backups[0]!, /before-v2/);
    const snapshot = new sqlite3.Database(join(directory, 'backups', backups[0]!), sqlite3.OPEN_READONLY);
    const version = await new Promise<{ user_version: number }>((resolve, reject) =>
      snapshot.get('PRAGMA user_version', (error, row) =>
        error ? reject(error) : resolve(row as { user_version: number }),
      ),
    );
    assert.equal(version.user_version, 1);
    await new Promise<void>((resolve, reject) =>
      snapshot.close((error) => (error ? reject(error) : resolve())),
    );
    await db.close();
    db = await Database.open(path);
    assert.equal((await readdir(join(directory, 'backups'))).length, 1);
  } finally {
    await db?.close();
    await new Promise<void>((resolve, reject) =>
      legacy.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(directory, { recursive: true });
  }
});

test('migration snapshots committed live WAL data, preserves IDs and relationships, and runs once', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-migration-'));
  const path = join(directory, 'existing.db');
  const old = new sqlite3.Database(path);
  let db: Database | undefined;
  try {
    await new Promise<void>((resolve, reject) =>
      old.exec(
        `
      PRAGMA journal_mode = WAL;
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT DEFAULT 'newcomer',created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE objects (id INTEGER PRIMARY KEY AUTOINCREMENT,author_id INTEGER NOT NULL,title TEXT NOT NULL,description TEXT,artifacts TEXT DEFAULT '[]',tags TEXT DEFAULT '[]',created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE reflexions (id INTEGER PRIMARY KEY AUTOINCREMENT,object_id INTEGER NOT NULL,author_id INTEGER NOT NULL,content TEXT NOT NULL,created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT,from_user_id INTEGER NOT NULL,to_user_id INTEGER NOT NULL,content TEXT NOT NULL,created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE dialog_requests (id INTEGER PRIMARY KEY AUTOINCREMENT,from_user_id INTEGER NOT NULL,to_user_id INTEGER NOT NULL,status TEXT DEFAULT 'pending',created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO users (id,username,password) VALUES (7,'Существующий автор','preserved-hash');
      INSERT INTO users (id,username,password) VALUES (8,'Существующий собеседник','other-hash');
      INSERT INTO objects (id,author_id,title) VALUES (11,7,'Существующее наблюдение');
      INSERT INTO reflexions (id,object_id,author_id,content) VALUES (21,11,8,'Существующий ответ');
      INSERT INTO dialog_requests (id,from_user_id,to_user_id,status) VALUES (31,7,8,'accepted');
      INSERT INTO messages (id,from_user_id,to_user_id,content) VALUES (41,7,8,'Существующая переписка');
    `,
        (error) => (error ? reject(error) : resolve()),
      ),
    );
    db = await Database.open(path);
    assert.equal((await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version, 8);
    const account = await db.get<{ id: number; username: string; password: string; email: null }>(
      'SELECT id,username,password,email FROM users WHERE id=7',
    );
    assert.equal(account?.username, 'Существующий автор');
    assert.equal(account?.password, 'preserved-hash');
    assert.equal(account?.email, null);
    assert.equal(
      (await db.get<{ author_id: number }>('SELECT author_id FROM objects WHERE id=11'))?.author_id,
      7,
    );
    assert.deepEqual(await db.get('SELECT id,object_id,author_id,content FROM reflexions WHERE id=21'), {
      id: 21,
      object_id: 11,
      author_id: 8,
      content: 'Существующий ответ',
    });
    assert.deepEqual(await db.get('SELECT id,from_user_id,to_user_id,content FROM messages WHERE id=41'), {
      id: 41,
      from_user_id: 7,
      to_user_id: 8,
      content: 'Существующая переписка',
    });
    assert.equal(
      (await db.get<{ status: string }>('SELECT status FROM dialog_requests WHERE id=31'))?.status,
      'accepted',
    );
    const backups = await readdir(join(directory, 'backups'));
    assert.equal(backups.length, 1);
    const snapshot = new sqlite3.Database(join(directory, 'backups', backups[0]!), sqlite3.OPEN_READONLY);
    const columns = await new Promise<{ name: string }[]>((resolve, reject) =>
      snapshot.all('PRAGMA table_info(users)', (error, rows) =>
        error ? reject(error) : resolve(rows as { name: string }[]),
      ),
    );
    assert.equal(
      columns.some((c) => c.name === 'email'),
      false,
    );
    const backedUp = await new Promise<{ content: string }>((resolve, reject) =>
      snapshot.get('SELECT content FROM messages WHERE id=41', (error, row) =>
        error ? reject(error) : resolve(row as { content: string }),
      ),
    );
    assert.equal(backedUp.content, 'Существующая переписка');
    await new Promise<void>((resolve, reject) =>
      snapshot.close((error) => (error ? reject(error) : resolve())),
    );
    await db.close();
    db = await Database.open(path);
    assert.equal((await readdir(join(directory, 'backups'))).length, 1);
    await db.close();
  } finally {
    await db?.close().catch(() => {});
    await new Promise<void>((resolve, reject) => old.close((error) => (error ? reject(error) : resolve())));
    await rm(directory, { recursive: true });
  }
});

for (const failure of ['backup', 'migration'] as const) {
  test(`${failure} failure leaves the legacy account schema and data unchanged`, async () => {
    const directory = await mkdtemp(join(tmpdir(), `disc-${failure}-failure-`));
    const path = join(directory, 'existing.db');
    const old = new sqlite3.Database(path);
    try {
      await new Promise<void>((resolve, reject) =>
        old.exec(
          `
        CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT DEFAULT 'newcomer',created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
        INSERT INTO users (id,username,password) VALUES (7,'Сохранённый автор','preserved-hash');
        ${failure === 'migration' ? 'CREATE TABLE user_settings (legacy_column TEXT);' : ''}
      `,
          (error) => (error ? reject(error) : resolve()),
        ),
      );
      if (failure === 'backup') await writeFile(join(directory, 'backups'), 'Prevent directory creation.');
      await assert.rejects(Database.open(path));
      const columns = await new Promise<{ name: string }[]>((resolve, reject) =>
        old.all('PRAGMA table_info(users)', (error, rows) =>
          error ? reject(error) : resolve(rows as { name: string }[]),
        ),
      );
      assert.equal(
        columns.some((column) => column.name === 'email'),
        false,
      );
      const account = await new Promise<{ username: string; password: string }>((resolve, reject) =>
        old.get('SELECT username,password FROM users WHERE id=7', (error, row) =>
          error ? reject(error) : resolve(row as { username: string; password: string }),
        ),
      );
      assert.equal(account.username, 'Сохранённый автор');
      assert.equal(account.password, 'preserved-hash');
      const version = await new Promise<{ user_version: number }>((resolve, reject) =>
        old.get('PRAGMA user_version', (error, row) =>
          error ? reject(error) : resolve(row as { user_version: number }),
        ),
      );
      assert.equal(version.user_version, 0);
    } finally {
      await new Promise<void>((resolve, reject) => old.close((error) => (error ? reject(error) : resolve())));
      await rm(directory, { recursive: true });
    }
  });
}
