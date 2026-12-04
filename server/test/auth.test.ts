import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jwt from 'jsonwebtoken';
import { Database } from '../src/db.js';
import { secretFromEnvironment, tokenUser } from '../src/auth.js';

test('development generates a persisted random secret and production requires explicit secret', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-secret-test-'));
  const path = join(directory, '.dev-jwt-secret');
  const oldSecret = process.env.JWT_SECRET;
  const oldMode = process.env.NODE_ENV;
  try {
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = 'development';
    const first = await secretFromEnvironment(path);
    assert.ok(first.length >= 64);
    assert.equal(await readFile(path, 'utf8'), first);
    assert.equal(await secretFromEnvironment(path), first);
    process.env.NODE_ENV = 'production';
    await assert.rejects(secretFromEnvironment(path), /JWT_SECRET/);
    process.env.JWT_SECRET = 'short';
    await assert.rejects(secretFromEnvironment(path), /32/);
    process.env.JWT_SECRET = 'configured-production-secret-is-long-enough';
    assert.equal(await secretFromEnvironment(path), 'configured-production-secret-is-long-enough');
  } finally {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
    if (oldMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldMode;
    await rm(directory, { recursive: true });
  }
});

test('signed tokens without an expiry cannot authenticate HTTP or socket sessions', async () => {
  const db = await Database.open(':memory:');
  try {
    const user = await db.run('INSERT INTO users (username,password) VALUES (?,?)', ['test', 'unused']);
    const secret = 'test-token-secret';
    const timeless = jwt.sign({ id: user.lastID }, secret);
    await assert.rejects(tokenUser(timeless, db, secret), /Сессия/);
  } finally {
    await db.close();
  }
});

test('initializing an existing SQLite file preserves observations and normalizes legacy arrays', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-data-test-'));
  const path = join(directory, 'existing.db');
  let db = await Database.open(path);
  try {
    const user = await db.run('INSERT INTO users (username,password) VALUES (?,?)', [
      'legacy-user',
      'existing-password-hash',
    ]);
    await db.run('INSERT INTO objects (author_id,title,tags,artifacts) VALUES (?,?,?,?)', [
      user.lastID,
      'Существующее наблюдение',
      '["Люди"]',
      '[]',
    ]);
    await db.close();
    db = await Database.open(path);
    const row = await db.get<{ title: string; tags: string }>('SELECT title,tags FROM objects WHERE id = 1');
    assert.equal(row?.title, 'Существующее наблюдение');
    assert.equal(row?.tags, '["Люди"]');
  } finally {
    await db.close();
    await rm(directory, { recursive: true });
  }
});
