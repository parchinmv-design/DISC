import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { io, type Socket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { createApplication } from './application-fixture.js';

let service: Awaited<ReturnType<typeof createApplication>>;
let base: string;
const secret = 'integration-test-secret-that-is-not-used-outside-tests';
type Account = { token: string; user: { id: number; username: string } };
const sockets: Socket[] = [];
async function request(path: string, method = 'GET', body?: unknown, token?: string) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
async function register(username: string): Promise<Account> {
  const result = await request('/auth/register', 'POST', {
    username,
    email: `${username}@example.test`,
    password: 'password123',
  });
  assert.equal(result.status, 201);
  return result.body;
}
async function connect(token?: string) {
  const socket = io(base, { transports: ['websocket'], auth: token ? { token } : {}, forceNew: true });
  sockets.push(socket);
  await once(socket, 'connect');
  return socket;
}
before(async () => {
  service = await createApplication({
    allowUnverifiedRegistration: true,
    dbPath: ':memory:',
    jwtSecret: secret,
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  const address = service.server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  for (const socket of sockets) socket.disconnect();
  await service.close();
});

test('guest daily prompt and empty search are public and static paths are reachable', async () => {
  assert.equal((await request('/daily-prompt')).status, 200);
  assert.deepEqual((await request('/objects/search')).body, []);
  assert.equal((await request('/objects/random')).status, 404);
  assert.equal((await request('/objects/not-a-number')).status, 400);
  assert.equal((await request('/objects?limit=-1')).status, 400);
  assert.equal((await request('/messages/1')).status, 401);
});

test('auth validates malformed values, rejects duplicates, expires tokens and loads current user', async () => {
  for (const body of [{}, { username: [], password: {} }, { username: 'ab', password: '12345' }]) {
    assert.equal((await request('/auth/register', 'POST', body)).status, 400);
    assert.equal((await request('/auth/login', 'POST', body)).status, 400);
  }
  const alice = await register('auth-alice');
  assert.equal(
    (
      await request('/auth/register', 'POST', {
        username: 'auth-alice',
        email: 'other@example.test',
        password: 'password123',
      })
    ).status,
    409,
  );
  assert.equal(
    (await request('/auth/login', 'POST', { email: 'auth-alice@example.test', password: 'wrong-password' }))
      .status,
    401,
  );
  const login = await request('/auth/login', 'POST', {
    email: 'auth-alice@example.test',
    password: 'password123',
  });
  assert.equal(login.status, 200);
  assert.equal((await request('/auth/me', 'GET', undefined, alice.token)).body.user, undefined);
  assert.equal((await request('/auth/me', 'GET', undefined, alice.token)).body.id, alice.user.id);
  const expired = jwt.sign({ id: alice.user.id }, secret, { expiresIn: -1 });
  assert.equal((await request('/auth/me', 'GET', undefined, expired)).status, 401);
  assert.equal((await request('/objects', 'GET', undefined, expired)).status, 401);
  assert.ok((jwt.decode(alice.token) as jwt.JwtPayload).exp);
});

test('objects parse stored arrays, filter exact tags and search, persist reflexions and toggle reactions', async () => {
  const alice = await register('object-alice');
  assert.equal((await request('/objects', 'POST', { title: 'Тест' })).status, 401);
  assert.equal(
    (await request('/objects', 'POST', { title: '  ', tags: 'not-array' }, alice.token)).status,
    400,
  );
  const created = await request(
    '/objects',
    'POST',
    {
      title: '  Свет в окне  ',
      description: 'Вечернее наблюдение',
      tags: ['город'],
      artifacts: [{ title: 'Тишина', description: 'Между словами' }],
    },
    alice.token,
  );
  assert.equal(created.status, 201);
  const id = created.body.id;
  assert.equal(typeof id, 'number');
  assert.equal(created.body.title, 'Свет в окне');
  assert.ok(created.body.created_at);
  assert.equal(created.body.my_reaction, null);
  assert.deepEqual(created.body.tags, ['город']);
  assert.deepEqual((await request('/objects/search?tag=гор')).body, []);
  assert.equal((await request('/objects/search?q=Свет&tag=город&sort=reactions')).body[0].id, id);
  assert.equal((await request('/objects/random')).status, 200);
  assert.equal(
    (await request('/objects/999999/reflexions', 'POST', { content: 'Привет' }, alice.token)).status,
    404,
  );
  assert.equal((await request(`/objects/${id}/react`, 'POST', { type: 'bad' }, alice.token)).status, 400);
  const ref = await request(
    `/objects/${id}/reflexions`,
    'POST',
    { content: '  Замечаю то же  ' },
    alice.token,
  );
  assert.equal(ref.status, 201);
  assert.equal(ref.body.object_id, id);
  assert.equal(ref.body.content, 'Замечаю то же');
  const reacted = await request(`/objects/${id}/react`, 'POST', { type: 'aware' }, alice.token);
  assert.deepEqual(reacted.body, { reactions: { aware: 1 }, my_reaction: 'aware' });
  const detail = (await request(`/objects/${id}`, 'GET', undefined, alice.token)).body;
  assert.equal(detail.my_reaction, 'aware');
  assert.equal(detail.reflexion_count, 1);
  assert.equal(detail.reflexions[0].content, 'Замечаю то же');
  assert.equal(
    (await request(`/objects/${id}/react`, 'POST', { type: 'aware' }, alice.token)).body.my_reaction,
    null,
  );
  await request(`/objects/${id}/react`, 'POST', { type: 'chaotic' }, alice.token);
  assert.deepEqual(
    (await request(`/objects/${id}/react`, 'POST', { type: null }, alice.token)).body.reactions,
    {},
  );
  for (const path of ['profile', 'objects', 'reflection', 'reflexions', 'achievements', 'interlocutors']) {
    assert.equal((await request(`/users/${alice.user.id}/${path}`)).status, 200, path);
    assert.equal((await request(`/users/999999/${path}`)).status, 404, path);
  }
  const stats = (await request(`/users/${alice.user.id}/reflection`)).body;
  assert.equal(stats.objects_created, 1);
  assert.equal(stats.reflexions_given, 1);
});

test('accepted dialogues protect messages and socket events only reach participants', async () => {
  const alice = await register('dialog-alice');
  const bob = await register('dialog-bob');
  const eve = await register('dialog-eve');
  const [a, b, e, guest] = await Promise.all([
    connect(alice.token),
    connect(bob.token),
    connect(eve.token),
    connect(),
  ]);
  const leaked: unknown[] = [];
  for (const socket of [e, guest]) {
    for (const event of ['new_message', 'new_dialog_request', 'dialog_update'])
      socket.on(event, (data) => leaked.push(data));
  }
  assert.equal(
    (await request('/dialog-requests', 'POST', { targetUserId: alice.user.id }, alice.token)).status,
    400,
  );
  assert.equal(
    (await request('/dialog-requests', 'POST', { targetUserId: 999999 }, alice.token)).status,
    404,
  );
  assert.equal((await request(`/messages/${bob.user.id}`, 'GET', undefined, alice.token)).status, 403);
  assert.equal(
    (await request('/messages', 'POST', { toUserId: bob.user.id, content: 'До согласия' }, alice.token))
      .status,
    403,
  );
  const requestEvent = once(b, 'new_dialog_request');
  const created = await request('/dialog-requests', 'POST', { targetUserId: bob.user.id }, alice.token);
  assert.equal(created.status, 201);
  assert.equal((await requestEvent)[0].from_user_id, alice.user.id);
  assert.equal(
    (await request('/dialog-requests', 'POST', { targetUserId: alice.user.id }, bob.token)).status,
    409,
  );
  const incoming = await request('/dialog-requests/incoming', 'GET', undefined, bob.token);
  assert.equal(incoming.body[0].id, created.body.id);
  assert.equal(
    (await request(`/dialog-requests/${created.body.id}/accept`, 'POST', {}, eve.token)).status,
    403,
  );
  assert.equal(
    (await request(`/dialog-requests/${created.body.id}/accept`, 'POST', {}, bob.token)).status,
    200,
  );
  assert.equal(
    (await request(`/dialog-requests/${created.body.id}/reject`, 'POST', {}, bob.token)).status,
    409,
  );
  const messageA = once(a, 'new_message');
  const messageB = once(b, 'new_message');
  const sent = await request(
    '/messages',
    'POST',
    { toUserId: bob.user.id, content: '  Только нам  ' },
    alice.token,
  );
  assert.equal(sent.status, 201);
  assert.equal((await messageA)[0].content, 'Только нам');
  assert.equal((await messageB)[0].id, sent.body.id);
  assert.equal(
    (await request(`/messages/${alice.user.id}`, 'GET', undefined, bob.token)).body[0].id,
    sent.body.id,
  );
  assert.deepEqual(
    (await request(`/users/${bob.user.id}/interlocutors`)).body.map((u: { id: number }) => u.id),
    [alice.user.id],
  );
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(leaked, []);
  const invalid = io(base, { transports: ['websocket'], auth: { token: 'invalid' }, reconnection: false });
  sockets.push(invalid);
  assert.ok((await once(invalid, 'connect_error'))[0]);
});

test('foreign keys remain enforced and errors hide database implementation details', async () => {
  await assert.rejects(
    service.db.run('INSERT INTO messages (from_user_id, to_user_id, content) VALUES (99999,99998,?)', ['x']),
  );
  const missing = await request('/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(typeof missing.body.error, 'string');
  assert.ok(!missing.body.error.includes('SQLITE'));
});

test('socket sessions stop receiving private messages when their JWT expires', async () => {
  const user = await register('short-socket-session');
  const token = jwt.sign({ id: user.user.id }, secret, { expiresIn: 1 });
  const socket = await connect(token);
  const result = await Promise.race([
    once(socket, 'disconnect').then(() => 'disconnected'),
    new Promise<string>((resolve) => setTimeout(() => resolve('still-connected'), 1600)),
  ]);
  assert.equal(result, 'disconnected');
});

test('invalid route ids and unexpected identifier types are rejected', async () => {
  assert.equal((await request('/objects/1e0')).status, 400);
  const user = await register('typed-identifiers');
  assert.equal(
    (await request('/dialog-requests', 'POST', { targetUserId: [user.user.id] }, user.token)).status,
    400,
  );
});

test('theme tags normalize casing and filters match Unicode case variants in legacy records before pagination', async () => {
  const user = await register('unicode-tags');
  const created = await request(
    '/objects',
    'POST',
    { title: 'Люди во дворе', tags: ['люди', 'ЛЮДИ'] },
    user.token,
  );
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.tags, ['Люди']);
  const legacy = await service.db.run('INSERT INTO objects (author_id,title,tags) VALUES (?,?,?)', [
    user.user.id,
    'Старый тег',
    JSON.stringify(['лЮдИ', 'НеОбЫчНыЙ']),
  ]);
  const filtered = await request('/objects/search?tag=Люди&order=asc&limit=1');
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body[0].id, created.body.id);
  const next = await request('/objects/search?tag=ЛЮДИ&order=asc&limit=1&offset=1');
  assert.equal(next.body[0].id, legacy.lastID);
  assert.deepEqual(next.body[0].tags, ['Люди', 'НеОбЫчНыЙ']);
  assert.equal((await request('/objects/search?tag=необычный')).body[0].id, legacy.lastID);
  assert.deepEqual((await request('/objects/search?tag=люд')).body, []);
});

test('login preserves exact legacy whitespace usernames and still accepts surrounding whitespace for normalized accounts', async () => {
  const password = await bcrypt.hash('legacy-password', 10);
  const legacy = await service.db.run('INSERT INTO users (username,password) VALUES (?,?)', [
    ' legacy-user ',
    password,
  ]);
  const login = await request('/auth/login', 'POST', {
    username: ' legacy-user ',
    password: 'legacy-password',
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.id, legacy.lastID);
  const normalized = await service.db.run('INSERT INTO users (username,password) VALUES (?,?)', [
    'normalized-user',
    await bcrypt.hash('password123', 10),
  ]);
  const fallback = await request('/auth/login', 'POST', {
    username: ' normalized-user ',
    password: 'password123',
  });
  assert.equal(fallback.status, 200);
  assert.equal(fallback.body.user.id, normalized.lastID);
});

test('search matches Cyrillic title and description without case sensitivity before pagination', async () => {
  const user = await register('unicode-search');
  const first = await request(
    '/objects',
    'POST',
    { title: 'Тишина в доме', description: 'Ночь' },
    user.token,
  );
  const second = await request(
    '/objects',
    'POST',
    { title: 'Другой вечер', description: 'Сначала ТИШИНА, потом музыка' },
    user.token,
  );
  const third = await request(
    '/objects',
    'POST',
    { title: 'Процент 100%', description: 'Буквальный символ' },
    user.token,
  );
  assert.equal((await request('/objects/search?q=ТИШИНА&order=asc&limit=1')).body[0].id, first.body.id);
  assert.equal(
    (await request('/objects/search?q=тишина&order=asc&limit=1&offset=1')).body[0].id,
    second.body.id,
  );
  const literal = await request('/objects/search?q=%25');
  assert.deepEqual(
    literal.body.map((row: { id: number }) => row.id),
    [third.body.id],
  );
});
