import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { api, tokenStorage, ApiError } from '../src/api.ts';
const values = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  },
});
afterEach(() => {
  mock.restoreAll();
  tokenStorage.clear();
});
test('registration sends email, username and password; normal login uses only email', async () => {
  const bodies: unknown[] = [];
  mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response('{}');
  });
  await api.register('alice@example.com', 'Alice', 'password123');
  await api.login('alice@example.com', 'password123');
  await api.login('legacy Alice', 'password123', true);
  assert.deepEqual(bodies, [
    { email: 'alice@example.com', username: 'Alice', password: 'password123' },
    { email: 'alice@example.com', password: 'password123' },
    { username: 'legacy Alice', password: 'password123' },
  ]);
});
test('settings updates retain the CAS version and only the selected settings group', async () => {
  tokenStorage.set('verified-token');
  let captured: unknown;
  mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    assert.equal(init?.method, 'PATCH');
    captured = JSON.parse(String(init?.body));
    return new Response('{}');
  });
  await api.updateSettings({ version: 4, appearance: { theme: 'forest' } });
  assert.deepEqual(captured, { version: 4, appearance: { theme: 'forest' } });
});
test('settings conflict and quota details remain available to the form', async () => {
  tokenStorage.set('verified-token');
  mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        JSON.stringify({
          error: 'Настройки изменились.',
          code: 'SETTINGS_CONFLICT',
          nextUsernameChangeAt: '2026-11-27T00:00:00.000Z',
        }),
        { status: 409 },
      ),
  );
  await assert.rejects(
    api.updateSettings({ version: 0, privacy: { showReflexions: false } }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 409 &&
      error.code === 'SETTINGS_CONFLICT' &&
      error.details?.nextUsernameChangeAt === '2026-11-27T00:00:00.000Z',
  );
});
test('an incorrect current email-binding password preserves the session and allows retry', async () => {
  tokenStorage.set('verified-token');
  let attempts = 0;
  mock.method(globalThis, 'fetch', async () => {
    attempts++;
    return attempts === 1
      ? new Response(JSON.stringify({ error: 'Неверный текущий пароль.', code: 'INVALID_PASSWORD' }), {
          status: 401,
        })
      : new Response(
          JSON.stringify({
            verificationRequired: true,
            challengeId: 'test-challenge',
            expiresAt: '2026-10-30T00:10:00Z',
            resendAt: '2026-10-30T00:01:00Z',
          }),
        );
  });
  await assert.rejects(
    api.bindEmail('alice@example.com', 'wrong-password'),
    (error: unknown) => error instanceof ApiError && error.code === 'INVALID_PASSWORD',
  );
  assert.equal(tokenStorage.get(), 'verified-token');
  assert.equal(tokenStorage.isVerified(), true);
  assert.equal((await api.bindEmail('alice@example.com', 'correct-password')).verificationRequired, true);
  assert.equal(attempts, 2);
});
