import sqlite3 from 'sqlite3';
import { mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { Database, type Parameters } from './db.js';

// Dependency order and explicit fields are part of the migration contract.
const tables = {
  users:
    'id,username,password,role,created_at,email,bio,username_changed_at,philosophy,gender,interests,avatar_data,avatar_version,email_verified_at',
  objects: 'id,author_id,title,description,artifacts,tags,created_at,pinned,closed',
  reflexions: 'id,object_id,author_id,content,created_at,parent_id,removed',
  reactions: 'id,user_id,object_id,type,created_at',
  dialog_requests: 'id,from_user_id,to_user_id,status,created_at',
  messages: 'id,from_user_id,to_user_id,content,created_at',
  user_settings: 'user_id,appearance,privacy,version',
  reflexion_reactions: 'user_id,reflexion_id,type,created_at',
  saved_objects: 'user_id,object_id,created_at',
  chronicle_program: 'id,starts_at,publisher_id,next_topics,next_index,version',
  chronicle_rounds: 'id,cycle_index,starts_at,voting_ends_at,ends_at,winner_id,object_id,archived_at',
  chronicle_options: 'id,round_id,position,title,description',
  chronicle_votes: 'round_id,user_id,option_id',
  chronicle_curators: 'user_id',
  chronicle_suggestions: 'id,round_id,user_id,title,description,created_at,status',
  site_owner: 'id,user_id',
  user_restrictions: 'user_id,kind,reason,expires_at,created_at,actor_id',
  reports:
    'id,reporter_id,target_type,target_id,reason,details,created_at,status,resolved_at,resolved_by,resolution',
  admin_audit: 'id,actor_id,action,target_type,target_id,reason,metadata,created_at',
  site_announcement: 'id,title,body,active,version',
} as const;
const identities = new Set([
  'users',
  'objects',
  'reflexions',
  'reactions',
  'dialog_requests',
  'messages',
  'chronicle_rounds',
  'chronicle_options',
]);
type Row = Record<string, string | number | Buffer | null>;
function canonical(row: Row, columns: string[]) {
  return JSON.stringify(
    columns.map((key) =>
      Buffer.isBuffer(row[key]) ? { hex: (row[key] as Buffer).toString('hex') } : row[key],
    ),
  );
}
function normalized(table: string, row: Row): Row {
  const copy = { ...row };
  for (const key of ['created_at', 'username_changed_at', 'email_verified_at']) {
    const value = copy[key];
    if (typeof value === 'string') {
      const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
      if (!Number.isFinite(date.getTime())) throw new Error(`Invalid ${table}.${key}; source is unchanged.`);
      copy[key] = date.toISOString();
    }
  }
  if (table === 'users') {
    if (typeof copy.email === 'string') copy.email = copy.email.trim().toLowerCase();
    if (copy.role === null) copy.role = 'newcomer';
  }
  if (table === 'objects') for (const key of ['tags', 'artifacts']) if (copy[key] === null) copy[key] = '[]';
  return copy;
}
/** A read-only source connection produces one consistent snapshot; the original is never migrated. */
export async function sqliteSnapshot(source: string, directory: string) {
  const sourcePath = resolve(source);
  await mkdir(directory, { recursive: true });
  const snapshot = join(resolve(directory), `sqlite-before-postgres-${randomUUID()}.db`);
  const connection = await new Promise<sqlite3.Database>((resolve, reject) => {
    const db = new sqlite3.Database(sourcePath, sqlite3.OPEN_READONLY, (error) =>
      error ? reject(error) : resolve(db),
    );
  });
  try {
    await new Promise<void>((resolve, reject) =>
      connection.run('VACUUM INTO ?', [snapshot], (error) => (error ? reject(error) : resolve())),
    );
    return snapshot;
  } finally {
    await new Promise<void>((resolve, reject) =>
      connection.close((error) => (error ? reject(error) : resolve())),
    );
  }
}
export async function transferSqlite(source: string, target: Database, snapshotDirectory: string) {
  if (target.dialect !== 'postgres')
    throw new Error('Перенос поддерживает только PostgreSQL в качестве назначения.');
  const snapshot = await sqliteSnapshot(source, snapshotDirectory);
  const origin = await Database.open(snapshot);
  const counts: Record<string, number> = {};
  try {
    const check = await origin.get<{ integrity_check: string }>('PRAGMA integrity_check');
    if (check?.integrity_check !== 'ok' || (await origin.all('PRAGMA foreign_key_check')).length)
      throw new Error('Проверка целостности SQLite не пройдена. Назначение не изменено.');
    await target.transaction(async () => {
      for (const table of Object.keys(tables)) {
        if (table === 'site_announcement') continue;
        if ((await target.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n)
          throw new Error('База назначения не пуста. Автоматическое объединение и перезапись запрещены.');
      }
      const pristine = await target.run(
        "DELETE FROM site_announcement WHERE id=1 AND title='' AND body='' AND active=0 AND version=1",
      );
      if (!pristine.changes)
        throw new Error('В базе назначения уже изменено объявление. Перезапись запрещена.');
      const parents: [number, number][] = [];
      const winners: [number, number][] = [];
      for (const [table, fields] of Object.entries(tables)) {
        const columns = fields.split(',');
        const order =
          table === 'chronicle_votes'
            ? 'round_id,user_id'
            : columns.filter((key) => key === 'id' || key.endsWith('_id')).join(',');
        let total = 0;
        for (;;) {
          const rows = await origin.all<Row>(
            `SELECT ${fields} FROM ${table} ORDER BY ${order} LIMIT 500 OFFSET ?`,
            [total],
          );
          if (!rows.length) break;
          for (const sourceRow of rows) {
            const row = normalized(table, sourceRow);
            if (table === 'reflexions' && row.parent_id !== null) {
              parents.push([Number(row.id), Number(row.parent_id)]);
              row.parent_id = null;
            }
            if (table === 'chronicle_rounds' && row.winner_id !== null) {
              winners.push([Number(row.id), Number(row.winner_id)]);
              row.winner_id = null;
            }
            await target.run(
              `INSERT INTO ${table}(${fields}) VALUES(${columns.map(() => '?').join(',')})`,
              columns.map((key) => row[key] ?? null) as Parameters,
            );
          }
          total += rows.length;
        }
        counts[table] = total;
      }
      for (const [id, parent] of parents)
        await target.run('UPDATE reflexions SET parent_id=? WHERE id=?', [parent, id]);
      for (const [id, winner] of winners)
        await target.run('UPDATE chronicle_rounds SET winner_id=? WHERE id=?', [winner, id]);
      // Compare every field, including hashes, settings and binary avatars, without logging their contents.
      for (const [table, fields] of Object.entries(tables)) {
        const columns = fields.split(',');
        const order =
          table === 'chronicle_votes'
            ? 'round_id,user_id'
            : columns.filter((key) => key === 'id' || key.endsWith('_id')).join(',');
        const hashes = [];
        for (const db of [origin, target]) {
          const digest = createHash('sha256');
          let total = 0;
          for (;;) {
            const rows = await db.all<Row>(
              `SELECT ${fields} FROM ${table} ORDER BY ${order} LIMIT 500 OFFSET ?`,
              [total],
            );
            if (!rows.length) break;
            for (const row of rows)
              digest.update(canonical(db === origin ? normalized(table, row) : row, columns) + '\n');
            total += rows.length;
          }
          if (total !== counts[table]) throw new Error(`Row count differs: ${table}. Import rolled back.`);
          hashes.push(digest.digest('hex'));
        }
        if (hashes[0] !== hashes[1]) throw new Error(`Content differs: ${table}. Import rolled back.`);
        if (identities.has(table))
          await target.get(
            `SELECT setval(pg_get_serial_sequence(?, 'id'),COALESCE((SELECT MAX(id) FROM ${table}),1),EXISTS(SELECT 1 FROM ${table}))`,
            [table],
          );
      }
    });
    return { snapshot, counts };
  } finally {
    await origin.close();
  }
}
