import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createApplication } from './application-fixture.js';

async function fixture(fail = false) {
  let now = Date.UTC(2026, 9, 30);
  const delivered: { email: string; code: string }[] = [];
  const secret = 'verification-tests-secret-only-not-for-production';
  const service = await createApplication({
    dbPath: ':memory:',
    jwtSecret: secret,
    now: () => now,
    mailer: {
      async sendCode(email, code) {
        if (fail) throw new Error('private SMTP error');
        delivered.push({ email, code });
      },
    },
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  const address = service.server.address();
  assert.ok(address && typeof address !== 'string');
  const request = async (path: string, body: unknown, token?: string) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  return { ...service, delivered, request, secret, advance: (ms: number) => (now += ms) };
}
const input = { email: ' Owner@Example.Test ', username: 'Наблюдатель', password: 'new-password-123' };

test('usernames require three trimmed characters and an occupied name cannot start another registration', async () => {
  const f = await fixture();
  try {
    for (const username of ['Я', 'Юя', '  Яя  '])
      assert.equal((await f.request('/auth/register', { ...input, username })).status, 400);
    assert.equal(f.delivered.length, 0);
    const pending = await f.request('/auth/register', { ...input, username: '  Мир  ' });
    assert.equal(pending.status, 202);
    const verified = await f.request('/auth/verify-email', {
      challengeId: pending.body.challengeId,
      code: f.delivered[0]!.code,
    });
    assert.equal(verified.status, 201);
    assert.equal(verified.body.user.username, 'Мир');
    const duplicate = await f.request('/auth/register', {
      ...input,
      email: 'other@example.test',
      username: 'Мир',
    });
    assert.equal(duplicate.status, 409);
    assert.equal(f.delivered.length, 1);
  } finally {
    await f.close();
  }
});

test('simultaneous confirmations for the same username create only one account', async () => {
  const f = await fixture();
  try {
    const first = await f.request('/auth/register', input);
    const second = await f.request('/auth/register', { ...input, email: 'second@example.test' });
    assert.equal(first.status, 202);
    assert.equal(second.status, 202);
    const results = await Promise.all([
      f.request('/auth/verify-email', { challengeId: first.body.challengeId, code: f.delivered[0]!.code }),
      f.request('/auth/verify-email', { challengeId: second.body.challengeId, code: f.delivered[1]!.code }),
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
    assert.equal(
      (await f.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users WHERE username=?', [input.username]))!
        .n,
      1,
    );
  } finally {
    await f.close();
  }
});

test('registration sends a code, creates no user/token until verification, stores only a keyed digest, and consumes once', async () => {
  const f = await fixture();
  try {
    const pending = await f.request('/auth/register', input);
    assert.equal(pending.status, 202);
    assert.equal(pending.body.token, undefined);
    assert.equal((await f.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users'))!.n, 0);
    assert.equal(f.delivered[0]!.email, 'owner@example.test');
    const record = await f.db.get<{ code_hash: string; password_hash: string }>(
      'SELECT code_hash,password_hash FROM registration_challenges',
    );
    assert.equal(record!.code_hash.length, 64);
    assert.ok(!record!.code_hash.includes(f.delivered[0]!.code));
    assert.ok(await bcrypt.compare(input.password, record!.password_hash));
    assert.equal(
      (await f.request('/auth/login', { email: input.email, password: input.password })).status,
      401,
    );
    const result = await f.request('/auth/verify-email', {
      challengeId: pending.body.challengeId,
      code: f.delivered[0]!.code,
    });
    assert.equal(result.status, 201);
    assert.equal(result.body.user.username, input.username);
    assert.ok(result.body.token);
    assert.ok(
      (await f.db.get<{ email_verified_at: string }>('SELECT email_verified_at FROM users'))!
        .email_verified_at,
    );
    assert.equal(
      (
        await f.request('/auth/verify-email', {
          challengeId: pending.body.challengeId,
          code: f.delivered[0]!.code,
        })
      ).status,
      410,
    );
    assert.equal(
      (await f.request('/auth/login', { email: 'OWNER@example.test', password: input.password })).status,
      200,
    );
  } finally {
    await f.close();
  }
});
test('wrong attempts persist; resend observes cooldown, invalidates the previous code, and expires at the exact deadline', async () => {
  const f = await fixture();
  try {
    const pending = await f.request('/auth/register', input);
    const id = pending.body.challengeId;
    assert.equal((await f.request('/auth/resend-code', { challengeId: id })).status, 429);
    for (let i = 0; i < 5; i++)
      assert.equal((await f.request('/auth/verify-email', { challengeId: id, code: '000000' })).status, 400);
    assert.equal(
      (await f.request('/auth/verify-email', { challengeId: id, code: f.delivered[0]!.code })).status,
      429,
    );
    f.advance(60_000);
    assert.equal((await f.request('/auth/resend-code', { challengeId: id })).status, 200);
    assert.equal(
      (await f.db.get<{ attempts: number }>('SELECT attempts FROM registration_challenges'))!.attempts,
      0,
    );
    f.advance(600_000);
    assert.equal(
      (await f.request('/auth/verify-email', { challengeId: id, code: f.delivered[1]!.code })).status,
      410,
    );
    assert.equal((await f.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users'))!.n, 0);
  } finally {
    await f.close();
  }
});
test('concurrent verification creates exactly one account; delivery errors cannot create accounts', async () => {
  const f = await fixture();
  try {
    const pending = await f.request('/auth/register', input);
    const payload = { challengeId: pending.body.challengeId, code: f.delivered[0]!.code };
    assert.deepEqual(
      (
        await Promise.all([
          f.request('/auth/verify-email', payload),
          f.request('/auth/verify-email', payload),
        ])
      )
        .map((r) => r.status)
        .sort(),
      [201, 410],
    );
  } finally {
    await f.close();
  }
  const broken = await fixture(true);
  try {
    const result = await broken.request('/auth/register', input);
    assert.equal(result.status, 503);
    assert.equal(result.body.code, 'MAIL_UNAVAILABLE');
    assert.ok(!JSON.stringify(result.body).includes('SMTP'));
    assert.equal((await broken.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users'))!.n, 0);
  } finally {
    await broken.close();
  }
});
test('email binding requires both the current password and an owner-specific email code; legacy access is preserved until success', async () => {
  const f = await fixture();
  try {
    const user = await f.db.run('INSERT INTO users(username,password) VALUES(?,?)', [
      'Legacy',
      await bcrypt.hash('old-password', 10),
    ]);
    const token = jwt.sign({ id: user.lastID }, f.secret, { expiresIn: '1h' });
    assert.equal(
      (await f.request('/me/email', { email: 'bind@example.test', password: 'incorrect' }, token)).status,
      401,
    );
    const pending = await f.request(
      '/me/email',
      { email: 'bind@example.test', password: 'old-password' },
      token,
    );
    assert.equal(pending.status, 202);
    assert.equal(
      (await f.request('/auth/login', { username: 'Legacy', password: 'old-password' })).status,
      200,
    );
    const payload = { challengeId: pending.body.challengeId, code: f.delivered[0]!.code };
    assert.equal((await f.request('/auth/verify-email', payload)).status, 403);
    assert.equal((await f.request('/me/email/verify', payload, token)).status, 200);
    assert.equal(
      (await f.request('/auth/login', { email: 'bind@example.test', password: 'old-password' })).status,
      200,
    );
    assert.equal(
      (await f.request('/auth/login', { username: 'Legacy', password: 'old-password' })).status,
      401,
    );
  } finally {
    await f.close();
  }
});
test('production cannot enable registration without email verification', async () => {
  await assert.rejects(
    createApplication({
      dbPath: ':memory:',
      jwtSecret: 'test',
      production: true,
      allowUnverifiedRegistration: true,
    }),
    /requires email verification/,
  );
});

test('one mailbox gets at most five codes per hour, including repeated registration; the exact hourly boundary resets the quota', async () => {
  const f = await fixture();
  try {
    let pending = await f.request('/auth/register', input);
    assert.equal(pending.status, 202);
    for (let i = 1; i < 5; i++) {
      f.advance(60_000);
      pending = await f.request('/auth/register', input);
      assert.equal(pending.status, 202);
    }
    f.advance(60_000);
    const blocked = await f.request('/auth/resend-code', { challengeId: pending.body.challengeId });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.resendAt, '2026-10-30T01:00:00.000Z');
    assert.equal(f.delivered.length, 5);
    f.advance(55 * 60_000);
    assert.equal(
      (await f.request('/auth/resend-code', { challengeId: pending.body.challengeId })).status,
      200,
    );
    assert.equal(f.delivered.length, 6);
  } finally {
    await f.close();
  }
});
