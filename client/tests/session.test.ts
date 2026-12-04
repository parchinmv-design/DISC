import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { api, tokenStorage, ApiError, subscribeSession } from '../src/api.ts';

const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    values.set(key, value);
  },
  removeItem: (key: string) => {
    values.delete(key);
  },
};
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
const unauthorized = () => new Response(JSON.stringify({ error: 'Сессия истекла.' }), { status: 401 });
beforeEach(() => {
  values.clear();
  tokenStorage.clear();
});
afterEach(() => {
  mock.restoreAll();
});

test('a cross-tab token change blocks a write before it can use the other account', async () => {
  tokenStorage.set('alice-token');
  storage.setItem('disc_token', 'bob-token');
  let sent = false;
  mock.method(globalThis, 'fetch', async () => {
    sent = true;
    return new Response('{}');
  });
  await assert.rejects(
    api.sendMessage(2, 'Written as Alice'),
    (error: unknown) => error instanceof ApiError && error.status === 409,
  );
  assert.equal(sent, false);
  assert.equal(storage.getItem('disc_token'), 'bob-token');
});

test('avatar uploads send binary bytes with their image type and reject responses from an old account', async () => {
  tokenStorage.set('alice-token');
  const file = new File(['image-bytes'], 'photo.png', { type: 'image/png' });
  let sent: RequestInit | undefined;
  let respond!: (response: Response) => void;
  mock.method(globalThis, 'fetch', async (_url: unknown, options?: RequestInit) => {
    sent = options;
    return new Promise<Response>((resolve) => {
      respond = resolve;
    });
  });
  const pending = api.uploadAvatar(file);
  assert.equal(sent?.body, file);
  assert.equal(new Headers(sent?.headers).get('Content-Type'), 'image/png');
  assert.equal(new Headers(sent?.headers).get('Authorization'), 'Bearer alice-token');
  tokenStorage.set('bob-token');
  respond(new Response(JSON.stringify({ id: 1, avatar_url: '/api/avatars/1/old' })));
  await assert.rejects(pending, (error: unknown) => error instanceof ApiError && error.status === 409);
  assert.equal(tokenStorage.get(), 'bob-token');
});

test('an expired protected request clears its matching session', async () => {
  tokenStorage.set('expired-token');
  mock.method(globalThis, 'fetch', async () => unauthorized());
  await assert.rejects(
    api.getIncomingDialogRequests(),
    (error: unknown) => error instanceof ApiError && error.status === 401,
  );
  assert.equal(tokenStorage.get(), null);
  assert.equal(storage.getItem('disc_token'), null);
});

test('a late 401 from an old session preserves a newer login', async () => {
  tokenStorage.set('old-token');
  let respond!: (response: Response) => void;
  mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
  );
  const request = api.getIncomingDialogRequests();
  tokenStorage.set('new-token');
  respond(unauthorized());
  await assert.rejects(request);
  assert.equal(tokenStorage.get(), 'new-token');
  assert.equal(storage.getItem('disc_token'), 'new-token');
});

test('wrong login credentials do not expire an existing session', async () => {
  tokenStorage.set('valid-token');
  mock.method(globalThis, 'fetch', async () => unauthorized());
  await assert.rejects(api.login('someone', 'wrong-password'));
  assert.equal(tokenStorage.get(), 'valid-token');
  assert.equal(storage.getItem('disc_token'), 'valid-token');
});

test('an old successful response cannot be rendered after another tab switches accounts', async () => {
  tokenStorage.set('alice-token');
  let respond!: (response: Response) => void;
  mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
  );
  const request = api.getMessages(2);
  storage.setItem('disc_token', 'bob-token');
  respond(new Response(JSON.stringify([{ id: 1, content: 'Alice private message' }])));
  await assert.rejects(request, (error: unknown) => error instanceof ApiError && error.status === 409);
});

test('restored credentials cannot perform protected work before the identity is verified', async () => {
  storage.setItem('disc_token', 'restored-token');
  const token = tokenStorage.restore();
  let sent = 0;
  mock.method(globalThis, 'fetch', async () => {
    sent++;
    return new Response(JSON.stringify({ id: 7, username: 'Alice', role: 'newcomer' }));
  });
  await assert.rejects(api.sendMessage(2, 'Premature write'));
  assert.equal(sent, 0);
  assert.equal((await api.me()).id, 7);
  assert.equal(tokenStorage.confirm(token!), true);
  await api.sendMessage(2, 'Verified write');
  assert.equal(sent, 2);
});

test('expiry signals never clear an account newly selected in another tab', () => {
  tokenStorage.set('alice-token');
  storage.setItem('disc_token', 'bob-token');
  const reasons: string[] = [];
  const unsubscribe = subscribeSession((reason) => reasons.push(reason));
  try {
    tokenStorage.expire('alice-token');
    assert.equal(storage.getItem('disc_token'), 'bob-token');
    assert.deepEqual(reasons, ['changed']);
  } finally {
    unsubscribe();
  }
});

test('matching expiry notifies the UI after removing the session', () => {
  tokenStorage.set('expired-token');
  const snapshots: (string | null)[] = [];
  const unsubscribe = subscribeSession((reason) => {
    if (reason === 'expired') snapshots.push(tokenStorage.get());
  });
  try {
    tokenStorage.expire('expired-token');
    assert.deepEqual(snapshots, [null]);
  } finally {
    unsubscribe();
  }
});

test('a late login result cannot replace a newer cross-tab account choice', async () => {
  let respond!: (response: Response) => void;
  mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
  );
  const login = api.login('Alice', 'password123');
  storage.setItem('disc_token', 'bob-token');
  respond(
    new Response(
      JSON.stringify({ token: 'alice-token', user: { id: 1, username: 'Alice', role: 'newcomer' } }),
    ),
  );
  await assert.rejects(login, (error: unknown) => error instanceof ApiError && error.status === 409);
  assert.equal(storage.getItem('disc_token'), 'bob-token');
});
