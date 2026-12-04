import assert from 'node:assert/strict';
import test from 'node:test';
import { Database } from '../src/db.js';

test('explicit seed creates Russian sample content only in an empty database', async () => {
  const modulePath = '../src/seed-data.ts';
  const api = await import(modulePath).catch(() => ({}));
  assert.equal(typeof api.seedDatabase, 'function', 'Missing explicit safe seed operation');
  const db = await Database.open(':memory:');
  try {
    await api.seedDatabase(db);
    const rows = await db.all<{ title: string; tags: string }>('SELECT title,tags FROM objects');
    assert.ok(rows.length >= 6);
    assert.ok(rows.every((row) => /[а-яё]/i.test(row.title)));
    assert.ok(rows.some((row) => JSON.parse(row.tags).includes('Повседневность')));
    const users = await db.all<{ password: string }>('SELECT password FROM users');
    assert.ok(users.length >= 3);
    assert.equal(new Set(users.map((user) => user.password)).size, users.length);
    await assert.rejects(api.seedDatabase(db), /не пуста/);
    assert.equal((await db.all('SELECT id FROM objects')).length, rows.length);
  } finally {
    await db.close();
  }
});
