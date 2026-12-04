import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { createApplication } from './application-fixture.js';

let service: Awaited<ReturnType<typeof createApplication>>;
let base: string;
let token: string;
let author: number;
async function request(path: string, body?: unknown) {
  const response = await fetch(`${base}/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
before(async () => {
  service = await createApplication({
    allowUnverifiedRegistration: true,
    dbPath: ':memory:',
    jwtSecret: 'hashtags-test-secret',
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  const address = service.server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
  const response = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'hashtag-author',
      email: 'hashtags@example.test',
      password: 'password123',
    }),
  });
  const account = await response.json();
  token = account.token;
  author = account.user.id;
});
after(async () => {
  await service.close();
});

test('hashtag discovery suggests philosophical topics before the first publication', async () => {
  const response = await fetch(`${base}/api/hashtags`);
  assert.equal(response.status, 200);
  const tags = await response.json();
  assert.ok(tags.some((item: { tag: string; count: number }) => item.tag === 'этика' && item.count === 0));
});

test('hashtag creation removes hash prefixes, deduplicates Unicode case and filters exact normalized tags', async () => {
  const result = await request('/objects', {
    title: 'Наблюдение об этике',
    tags: ['#Этика', 'этика', '##ЛЮДИ', 'свобода выбора'],
  });
  assert.equal(result.status, 201);
  assert.deepEqual(result.body.tags, ['Этика', 'Люди', 'свобода_выбора']);
  for (const tag of ['#ЭТИКА', 'этика']) {
    const filtered = await request(`/objects/search?tag=${encodeURIComponent(tag)}`);
    assert.deepEqual(
      filtered.body.map((item: { id: number }) => item.id),
      [result.body.id],
    );
  }
  assert.deepEqual((await request('/objects/search?tag=эти')).body, []);
});

test('catalog counts publications once per tag and merges legacy spelling without rewriting stored data', async () => {
  const raw = JSON.stringify(['#этика', 'ЭТИКА', 'свобода выбора']);
  const legacy = await service.db.run('INSERT INTO objects (author_id,title,tags) VALUES (?,?,?)', [
    author,
    'Старое наблюдение',
    raw,
  ]);
  const catalog = await request('/hashtags?q=ЭТИ');
  assert.equal(catalog.status, 200);
  assert.equal(catalog.body.length, 1);
  assert.equal(catalog.body[0].count, 2);
  const filtered = await request('/objects/search?tag=свобода_выбора&order=asc&limit=1&offset=1');
  assert.equal(filtered.body[0].id, legacy.lastID);
  assert.equal(
    (await service.db.get<{ tags: string }>('SELECT tags FROM objects WHERE id = ?', [legacy.lastID]))?.tags,
    raw,
  );
});

test('catalog finds custom tags, treats query characters literally and bounds results', async () => {
  assert.equal((await request('/objects', { title: 'Свой тег', tags: ['#редкая_мысль'] })).status, 201);
  assert.deepEqual((await request('/hashtags?q=РЕДКАЯ')).body, [{ tag: 'редкая_мысль', count: 1 }]);
  assert.deepEqual((await request('/hashtags?q=%25')).body, []);
  assert.equal((await request('/hashtags?limit=2')).body.length, 2);
  assert.equal((await request('/hashtags?limit=0')).status, 400);
});

test('new hashtag validation rejects empty names, punctuation and excess length', async () => {
  for (const tags of [
    ['###'],
    ['не!тег'],
    ['a'.repeat(41)],
    Array.from({ length: 11 }, (_, i) => `tag${i}`),
  ]) {
    assert.equal((await request('/objects', { title: 'Ошибочный тег', tags })).status, 400);
  }
  assert.equal(
    (await request('/objects', { title: 'Максимальный тег', tags: [`#${'я'.repeat(40)}`] })).status,
    201,
  );
});
