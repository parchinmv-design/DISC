import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { Database } from '../src/db.js';
import { transferSqlite } from '../src/transfer.js';
import { createApplication } from './application-fixture.js';

test(
  'SQLite transfers every relationship, private settings, binary avatars and stable IDs to PostgreSQL, verifies content and refuses a nonempty target',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'xid-transfer-'));
    const path = join(dir, 'original.db');
    const origin = await Database.open(path);
    const target = await createApplication({ dbPath: ':memory:', jwtSecret: 'transfer-test-secret' });
    try {
      await origin.run(
        'INSERT INTO users(id,username,password,email,avatar_data,avatar_version) VALUES(?,?,?,?,?,?)',
        [41, 'Original', 'preserved-hash', ' Mixed@Example.Test ', Buffer.from([1, 2, 3]), 'v1'],
      );
      await origin.run('INSERT INTO objects(id,author_id,title,tags) VALUES(?,?,?,?)', [
        81,
        41,
        'Сохранённое наблюдение',
        '["Люди"]',
      ]);
      await origin.run('INSERT INTO reflexions(id,object_id,author_id,content) VALUES(?,?,?,?)', [
        91,
        81,
        41,
        'Первый ответ',
      ]);
      await origin.run('INSERT INTO reflexions(id,object_id,author_id,content,parent_id) VALUES(?,?,?,?,?)', [
        92,
        81,
        41,
        'Вложенный ответ',
        91,
      ]);
      await origin.run('INSERT INTO user_settings(user_id,appearance,privacy,version) VALUES(?,?,?,?)', [
        41,
        '{"theme":"forest"}',
        '{"showPersonalInfo":false}',
        9,
      ]);
      await origin.run('INSERT INTO saved_objects(user_id,object_id) VALUES(?,?)', [41, 81]);
      await origin.run('INSERT INTO reflexion_reactions(user_id,reflexion_id,type) VALUES(?,?,?)', [
        41,
        92,
        'aware',
      ]);
      await origin.run('INSERT INTO reactions(user_id,object_id,type) VALUES(?,?,?)', [41, 81, 'chaotic']);
      await origin.run('INSERT INTO messages(from_user_id,to_user_id,content) VALUES(?,?,?)', [
        41,
        41,
        'Приватное сообщение',
      ]);
      const start = Date.UTC(2026, 9, 1);
      await origin.run('INSERT INTO chronicle_program(id,starts_at,publisher_id) VALUES(1,?,?)', [start, 41]);
      await origin.run(
        'INSERT INTO chronicle_rounds(id,cycle_index,starts_at,voting_ends_at,ends_at,object_id,archived_at) VALUES(51,0,?,?,?,?,?)',
        [start, start + 86_400_000, start + 604_800_000, 81, start + 604_800_000],
      );
      await origin.run(
        'INSERT INTO chronicle_options(id,round_id,position,title,description) VALUES(61,51,0,?,?)',
        ['Тема недели', 'Описание'],
      );
      await origin.run('UPDATE chronicle_rounds SET winner_id=61 WHERE id=51');
      await origin.run('INSERT INTO chronicle_votes(round_id,user_id,option_id) VALUES(51,41,61)');
      await origin.run('INSERT INTO chronicle_curators(user_id) VALUES(41)');
      await origin.run(
        "INSERT INTO chronicle_suggestions(id,round_id,user_id,title,description,created_at) VALUES('b37b2fbe-4034-4c40-8941-292e438e31ea',51,41,'Новый вопрос','Сохранённое предложение',?)",
        [start],
      );
      const before = createHash('sha256')
        .update(await readFile(path))
        .digest('hex');
      const result = await transferSqlite(path, target.db, join(dir, 'snapshots'));
      assert.equal(result.counts.users, 1);
      assert.equal(result.counts.reflexions, 2);
      assert.equal(result.counts.chronicle_suggestions, 1);
      assert.equal(
        (await target.db.get<{ email: string; password: string }>(
          'SELECT email,password FROM users WHERE id=41',
        ))!.email,
        'mixed@example.test',
      );
      assert.equal(
        (await target.db.get<{ password: string }>('SELECT password FROM users WHERE id=41'))!.password,
        'preserved-hash',
      );
      assert.deepEqual(
        (await target.db.get<{ avatar_data: Buffer }>('SELECT avatar_data FROM users WHERE id=41'))!
          .avatar_data,
        Buffer.from([1, 2, 3]),
      );
      assert.equal(
        (await target.db.get<{ parent_id: number }>('SELECT parent_id FROM reflexions WHERE id=92'))!
          .parent_id,
        91,
      );
      assert.equal(
        (await target.db.get<{ version: number }>('SELECT version FROM user_settings WHERE user_id=41'))!
          .version,
        9,
      );
      assert.equal(
        (await target.db.get<{ winner_id: number }>('SELECT winner_id FROM chronicle_rounds WHERE id=51'))!
          .winner_id,
        61,
      );
      assert.equal(
        (await target.db.get<{ option_id: number }>(
          'SELECT option_id FROM chronicle_votes WHERE user_id=41',
        ))!.option_id,
        61,
      );
      assert.equal(
        createHash('sha256')
          .update(await readFile(path))
          .digest('hex'),
        before,
      );
      assert.ok(
        (await target.db.run('INSERT INTO users(username,password) VALUES(?,?)', ['Next', 'hash'])).lastID >
          41,
      );
      await assert.rejects(transferSqlite(path, target.db, join(dir, 'snapshots')), /не пуста/);
      assert.equal((await target.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users'))!.n, 2);
    } finally {
      await origin.close();
      await target.close();
      await rm(dir, { recursive: true });
    }
  },
);
