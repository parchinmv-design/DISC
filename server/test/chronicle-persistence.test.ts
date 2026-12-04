import assert from 'node:assert/strict';
import { removeAdminSchema } from './legacy-admin-schema.js';
import test from 'node:test';
import { mkdir, mkdtemp, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Database } from '../src/db.js';
import { ChronicleService } from '../src/chronicles.js';
import { DatabaseChronicleStore } from '../src/chronicle-store.js';
import { CHRONICLE_DAY, CHRONICLE_WEEK } from '../../shared/chronicles.js';

const artifactRoot = 'A:/AI-Lab/artifacts/disc-chronicles-2026-10-30/tests';
test('votes, plans, identity and archive survive restarts; separate connections choose exactly one winner', async () => {
  await mkdir(artifactRoot, { recursive: true });
  const directory = await mkdtemp(join(artifactRoot, 'restart-'));
  const path = join(directory, 'disc.db');
  let clock = Date.UTC(2026, 9, 30);
  let a = await Database.open(path);
  let b: Database | undefined;
  try {
    let service = new ChronicleService(new DatabaseChronicleStore(a), () => clock);
    const initial = await service.current();
    const user = (await a.run("INSERT INTO users(username,password) VALUES('curator','not-a-login')")).lastID;
    await a.run('INSERT INTO chronicle_curators(user_id) VALUES(?)', [user]);
    let plan = await service.management(user);
    plan = await service.updateManagement(user, {
      version: plan.version,
      topics: plan.topics.map((topic, i) => ({ ...topic, title: `После перезапуска ${i}` })),
    });
    b = await Database.open(path);
    const other = new ChronicleService(new DatabaseChronicleStore(b), () => clock);
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        (i % 2 ? service : other).vote(initial.current.id, initial.current.options[i % 2]!.id, user),
      ),
    );
    assert.equal((await service.current(user)).current.totalVotes, 1);
    const mine = (await service.current(user)).current.myVote;
    clock += CHRONICLE_DAY;
    const results = await Promise.all([service.current(user), other.current(user), service.current(user)]);
    assert.equal(new Set(results.map((result) => result.current.observationId)).size, 1);
    assert.equal((await a.get<{ n: number }>('SELECT COUNT(*) AS n FROM objects'))?.n, 1);
    await b.close();
    b = undefined;
    await a.close();
    a = await Database.open(path);
    service = new ChronicleService(new DatabaseChronicleStore(a), () => clock);
    const reopened = await service.current(user);
    assert.equal(reopened.current.id, initial.current.id);
    assert.equal(reopened.current.startsAt, initial.current.startsAt);
    assert.equal(reopened.current.myVote, mine);
    assert.equal(reopened.canManage, true);
    assert.deepEqual((await service.management(user)).topics, plan.topics);
    clock += 6 * CHRONICLE_DAY;
    await service.tick();
    const next = await service.current();
    assert.equal(next.current.startsAt, initial.current.startsAt + CHRONICLE_WEEK);
    assert.deepEqual(
      next.current.options.map((o) => o.title),
      plan.topics.map((t) => t.title),
    );
    assert.equal((await service.archive(0, 12)).items[0]?.id, initial.current.id);
  } finally {
    await b?.close();
    await a.close();
  }
});

test('v3 migration preserves existing IDs and content and creates a readable pre-v4 backup once', async () => {
  await mkdir(artifactRoot, { recursive: true });
  const directory = await mkdtemp(join(artifactRoot, 'migration-'));
  const path = join(directory, 'disc.db');
  let db = await Database.open(path);
  try {
    await db.run(
      "INSERT INTO users(id,username,password) VALUES(41,'Существующий пользователь','preserved')",
    );
    await db.run("INSERT INTO objects(id,author_id,title) VALUES(81,41,'Существующая запись')");
    await db.run(
      "INSERT INTO reflexions(id,object_id,author_id,content) VALUES(91,81,41,'Существующий ответ')",
    );
    await db.exec(removeAdminSchema);
    await db.exec(`DROP TABLE chronicle_votes; DROP TABLE chronicle_curators; DROP TABLE chronicle_program;
      DROP TABLE chronicle_options; DROP TABLE chronicle_rounds;
      DROP TABLE registration_challenges; ALTER TABLE users DROP COLUMN email_verified_at; PRAGMA user_version=3;`);
    await db.close();
    db = await Database.open(path);
    assert.equal((await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version, 8);
    assert.deepEqual(await db.get('SELECT id,object_id,author_id,content FROM reflexions WHERE id=91'), {
      id: 91,
      object_id: 81,
      author_id: 41,
      content: 'Существующий ответ',
    });
    assert.equal(
      (await db.get<{ password: string }>('SELECT password FROM users WHERE id=41'))?.password,
      'preserved',
    );
    assert.equal((await db.all('PRAGMA foreign_key_check')).length, 0);
    const files = await readdir(join(directory, 'backups'));
    assert.equal(files.length, 1);
    assert.match(files[0]!, /before-v4/);
    const sqlite3 = (await import('sqlite3')).default;
    const snapshot = new sqlite3.Database(join(directory, 'backups', files[0]!), sqlite3.OPEN_READONLY);
    const version = await new Promise<{ user_version: number }>((resolve, reject) =>
      snapshot.get('PRAGMA user_version', (error, row) =>
        error ? reject(error) : resolve(row as { user_version: number }),
      ),
    );
    assert.equal(version.user_version, 3);
    await new Promise<void>((resolve, reject) =>
      snapshot.close((error) => (error ? reject(error) : resolve())),
    );
    await db.close();
    db = await Database.open(path);
    assert.equal((await readdir(join(directory, 'backups'))).length, 1);
  } finally {
    await db.close();
  }
});
