import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import { createApplication } from './application-fixture.js';

test('recommendations respect personal interests and own signals, isolate accounts and paginate after ranking', async () => {
  const secret = 'recommendations-test-secret';
  const f = await createApplication({ dbPath: ':memory:', jwtSecret: secret });
  try {
    const alice = (
      await f.db.run('INSERT INTO users(username,password,interests) VALUES(?,?,?)', [
        'Alice',
        'hash',
        '["Этика"]',
      ])
    ).lastID;
    const bob = (
      await f.db.run('INSERT INTO users(username,password,interests) VALUES(?,?,?)', [
        'Bob',
        'hash',
        '["Искусство"]',
      ])
    ).lastID;
    const ethics = (
      await f.db.run('INSERT INTO objects(author_id,title,tags) VALUES(?,?,?)', [
        alice,
        'Об этике',
        '["эТИКА"]',
      ])
    ).lastID;
    const art = (
      await f.db.run('INSERT INTO objects(author_id,title,tags) VALUES(?,?,?)', [
        bob,
        'Об искусстве',
        '["Искусство"]',
      ])
    ).lastID;
    const other = (
      await f.db.run('INSERT INTO objects(author_id,title,tags) VALUES(?,?,?)', [
        bob,
        'О природе',
        '["Природа"]',
      ])
    ).lastID;
    f.server.listen(0, '127.0.0.1');
    await once(f.server, 'listening');
    const address = f.server.address();
    assert.ok(address && typeof address !== 'string');
    const request = (query: string, userId?: number) =>
      fetch(`http://127.0.0.1:${address.port}/api/objects?sort=recommended${query}`, {
        headers: userId
          ? { Authorization: `Bearer ${jwt.sign({ id: userId }, secret, { expiresIn: '1h' })}` }
          : {},
      });
    assert.equal((await request('')).status, 401);
    assert.equal((await (await request('&limit=1', alice)).json())[0].id, ethics);
    assert.equal((await (await request('&limit=1', bob)).json())[0].id, art);
    await f.db.run('INSERT INTO reactions(user_id,object_id,type) VALUES(?,?,?)', [alice, other, 'aware']);
    await f.db.run('INSERT INTO saved_objects(user_id,object_id) VALUES(?,?)', [alice, other]);
    const ranked = await (await request('', alice)).json();
    assert.deepEqual(
      ranked.map((row: { id: number }) => row.id),
      [other, ethics, art],
    );
    assert.equal(ranked[0].score, undefined);
    assert.equal((await (await request('&limit=1&offset=1', alice)).json())[0].id, ethics);
    assert.equal((await (await request('&tag=ЭТИКА', alice)).json())[0].id, ethics);
    assert.equal((await (await request('&limit=1', bob)).json())[0].id, art);
  } finally {
    await f.close();
  }
});
