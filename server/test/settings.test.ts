import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { createApplication } from './application-fixture.js';

const secret = 'settings-integration-secret-only-used-in-tests';
async function fixture(now = Date.parse('2026-10-27T12:00:00Z')) {
  let clock = now;
  const service = await createApplication({
    allowUnverifiedRegistration: true,
    dbPath: ':memory:',
    jwtSecret: secret,
    now: () => clock,
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  const address = service.server.address();
  assert.ok(address && typeof address !== 'string');
  async function request(path: string, method = 'GET', body?: unknown, token?: string) {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  }
  async function register(name: string) {
    const response = await request('/auth/register', 'POST', {
      username: name,
      email: `${name}@example.test`,
      password: 'password123',
    });
    assert.equal(response.status, 201);
    return response.body as { token: string; user: { id: number; username: string } };
  }
  return {
    ...service,
    request,
    register,
    setNow: (value: number) => {
      clock = value;
    },
  };
}

test('email registration normalizes identities, requires email and never publishes private account fields', async () => {
  const f = await fixture();
  try {
    assert.equal(
      (await f.request('/auth/register', 'POST', { username: 'without-email', password: 'password123' }))
        .status,
      400,
    );
    assert.equal(
      (
        await f.request('/auth/register', 'POST', {
          username: 'bad-email',
          email: 'oops',
          password: 'password123',
        })
      ).status,
      400,
    );
    const registered = await f.request('/auth/register', 'POST', {
      username: 'Alice',
      email: ' Alice@Example.TEST ',
      password: 'password123',
    });
    assert.equal(registered.status, 201);
    assert.equal(registered.body.user.email, 'alice@example.test');
    assert.equal(registered.body.user.password, undefined);
    const login = await f.request('/auth/login', 'POST', {
      email: ' ALICE@example.test ',
      password: 'password123',
    });
    assert.equal(login.status, 200);
    assert.equal(
      (await f.request('/auth/login', 'POST', { username: 'Alice', password: 'password123' })).status,
      401,
    );
    assert.equal(
      (
        await f.request('/auth/register', 'POST', {
          username: 'Another',
          email: 'ALICE@example.test',
          password: 'password123',
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await f.request('/auth/register', 'POST', {
          username: 'Alice',
          email: 'other@example.test',
          password: 'password123',
        })
      ).status,
      409,
    );
    const profile = await f.request(`/users/${registered.body.user.id}/profile`);
    assert.equal(profile.status, 200);
    for (const key of ['email', 'password', 'username_changed_at', 'next_username_change_at'])
      assert.equal(profile.body[key], undefined);
    const me = await f.request('/auth/me', 'GET', undefined, login.body.token);
    assert.equal(me.body.email, 'alice@example.test');
    assert.equal(me.body.next_username_change_at, '2026-11-26T12:00:00.000Z');
  } finally {
    await f.close();
  }
});

test('legacy names keep exact whitespace login until an email is bound with the current password', async () => {
  const f = await fixture();
  try {
    await f.db.run('INSERT INTO users (username,password) VALUES (?,?)', [
      ' legacy-user ',
      await bcrypt.hash('legacy-password', 10),
    ]);
    const login = await f.request('/auth/login', 'POST', {
      username: ' legacy-user ',
      password: 'legacy-password',
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.email, null);
    assert.equal(
      (
        await f.request(
          '/me/email',
          'POST',
          { email: 'old@example.test', password: 'incorrect' },
          login.body.token,
        )
      ).status,
      401,
    );
    assert.equal(
      (
        await f.request(
          '/me/email',
          'POST',
          { email: ' Old@Example.Test ', password: 'legacy-password' },
          login.body.token,
        )
      ).status,
      200,
    );
    assert.equal(
      (await f.request('/auth/login', 'POST', { username: ' legacy-user ', password: 'legacy-password' }))
        .status,
      401,
    );
    assert.equal(
      (await f.request('/auth/login', 'POST', { email: 'old@example.test', password: 'legacy-password' }))
        .status,
      200,
    );
    assert.equal(
      (
        await f.request(
          '/me/email',
          'POST',
          { email: 'changed@example.test', password: 'legacy-password' },
          login.body.token,
        )
      ).status,
      409,
    );
  } finally {
    await f.close();
  }
});

for (const [timing, now] of [
  ['before the initial rename deadline', '2026-10-27T11:59:59.999Z'],
  ['at the initial rename deadline', '2026-10-27T12:00:00.000Z'],
] as const) {
  test(`unchanged legacy usernames allow bio edits without consuming cooldown ${timing}`, async () => {
    const f = await fixture(Date.parse(now));
    try {
      const legacyName = ' legacy-user ';
      const row = await f.db.run('INSERT INTO users (username,password,created_at) VALUES (?,?,?)', [
        legacyName,
        'not-a-usable-password',
        '2026-09-27T12:00:00.000Z',
      ]);
      const token = jwt.sign({ id: row.lastID }, secret, { expiresIn: '1h' });
      const saved = await f.request(
        '/me/profile',
        'PATCH',
        { username: legacyName, bio: '  Updated legacy biography.  ' },
        token,
      );
      assert.equal(saved.status, 200);
      assert.equal(saved.body.username, legacyName);
      assert.equal(saved.body.bio, 'Updated legacy biography.');
      assert.equal(saved.body.username_changed_at, null);
      assert.equal(saved.body.next_username_change_at, '2026-10-27T12:00:00.000Z');
      const persisted = (await f.request('/auth/me', 'GET', undefined, token)).body;
      assert.equal(persisted.username, legacyName);
      assert.equal(persisted.bio, 'Updated legacy biography.');
      assert.equal(persisted.username_changed_at, null);
      assert.equal(persisted.next_username_change_at, '2026-10-27T12:00:00.000Z');
    } finally {
      await f.close();
    }
  });
}

test('eligible legacy username changes still validate, normalize and start cooldown only on success', async () => {
  const f = await fixture();
  try {
    const row = await f.db.run('INSERT INTO users (username,password,created_at) VALUES (?,?,?)', [
      ' legacy-user ',
      'not-a-usable-password',
      '2026-09-27T12:00:00.000Z',
    ]);
    const token = jwt.sign({ id: row.lastID }, secret, { expiresIn: '1h' });
    await f.register('occupied-legacy');
    for (const username of ['', '   ', 'ab', 'x'.repeat(31), ['invalid']]) {
      assert.equal(
        (await f.request('/me/profile', 'PATCH', { username, bio: 'Must not be saved.' }, token)).status,
        400,
      );
    }
    assert.equal(
      (await f.request('/me/profile', 'PATCH', { username: ' occupied-legacy ' }, token)).status,
      409,
    );
    const unchanged = (await f.request('/auth/me', 'GET', undefined, token)).body;
    assert.equal(unchanged.username, ' legacy-user ');
    assert.equal(unchanged.bio, '');
    assert.equal(unchanged.username_changed_at, null);
    const renamed = await f.request(
      '/me/profile',
      'PATCH',
      { username: '  renamed-legacy  ', bio: 'Renamed legacy biography.' },
      token,
    );
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.username, 'renamed-legacy');
    assert.equal(renamed.body.bio, 'Renamed legacy biography.');
    assert.equal(renamed.body.username_changed_at, '2026-10-27T12:00:00.000Z');
    assert.equal(renamed.body.next_username_change_at, '2026-11-26T12:00:00.000Z');
    f.setNow(Date.parse('2026-11-26T11:59:59.999Z'));
    assert.equal(
      (await f.request('/me/profile', 'PATCH', { username: 'another-legacy-name' }, token)).status,
      403,
    );
    f.setNow(Date.parse('2026-11-26T12:00:00.000Z'));
    assert.equal(
      (await f.request('/me/profile', 'PATCH', { username: 'another-legacy-name' }, token)).status,
      200,
    );
  } finally {
    await f.close();
  }
});

test('username changes enforce the exact server 30-day boundary and preserve public authorship and JWT identity', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('rename-alice');
    await f.db.run('UPDATE users SET created_at = ? WHERE id = ?', [
      '2026-09-27T12:00:00.000Z',
      alice.user.id,
    ]);
    f.setNow(Date.parse('2026-10-27T11:59:59.999Z'));
    const denied = await f.request('/me/profile', 'PATCH', { username: 'renamed-alice' }, alice.token);
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'USERNAME_COOLDOWN');
    assert.equal(denied.body.nextUsernameChangeAt, '2026-10-27T12:00:00.000Z');
    assert.equal(
      (
        await f.request(
          '/me/profile',
          'PATCH',
          { username: 'rename-alice', bio: 'Моя философия.' },
          alice.token,
        )
      ).status,
      200,
    );
    assert.equal((await f.request('/auth/me', 'GET', undefined, alice.token)).body.username_changed_at, null);
    const observation = await f.request(
      '/objects',
      'POST',
      { title: 'Вопрос времени', description: 'Почему мы ждём?', tags: [], artifacts: [] },
      alice.token,
    );
    f.setNow(Date.parse('2026-10-27T12:00:00Z'));
    const renamed = await f.request('/me/profile', 'PATCH', { username: 'renamed-alice' }, alice.token);
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.id, alice.user.id);
    assert.equal(renamed.body.next_username_change_at, '2026-11-26T12:00:00.000Z');
    assert.equal((await f.request(`/objects/${observation.body.id}`)).body.author_name, 'renamed-alice');
    assert.equal((await f.request('/auth/me', 'GET', undefined, alice.token)).body.username, 'renamed-alice');
    assert.equal(
      (await f.request('/me/profile', 'PATCH', { username: 'too-soon-again' }, alice.token)).status,
      403,
    );
    assert.equal(
      (await f.request('/me/profile', 'PATCH', { bio: 'x'.repeat(301) }, alice.token)).status,
      400,
    );
  } finally {
    await f.close();
  }
});

test('concurrent rename attempts allow one change and duplicate-name failures never consume cooldown', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('race-alice');
    await f.register('occupied-name');
    await f.db.run('UPDATE users SET created_at = ? WHERE id = ?', ['2026-09-01 00:00:00', alice.user.id]);
    assert.equal(
      (await f.request('/me/profile', 'PATCH', { username: 'occupied-name' }, alice.token)).status,
      409,
    );
    assert.equal((await f.request('/auth/me', 'GET', undefined, alice.token)).body.username_changed_at, null);
    const results = await Promise.all(
      ['race-one', 'race-two'].map((username) =>
        f.request('/me/profile', 'PATCH', { username }, alice.token),
      ),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 403]);
  } finally {
    await f.close();
  }
});

test('settings validate partial changes, preserve defaults and reject stale concurrent saves', async () => {
  const f = await fixture();
  try {
    assert.equal((await f.request('/me/settings')).status, 401);
    const alice = await f.register('settings-alice');
    const initial = (await f.request('/me/settings', 'GET', undefined, alice.token)).body;
    assert.equal(initial.appearance.theme, 'sage');
    assert.equal(initial.appearance.pattern, 'none');
    assert.equal(initial.privacy.incomingDailyLimit, 10);
    const saved = await f.request(
      '/me/settings',
      'PATCH',
      {
        version: initial.version,
        appearance: { theme: 'violet', font: 'noto-serif', textSize: 100, pattern: 'orbits' },
        privacy: { showAchievements: false },
      },
      alice.token,
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.body.appearance.pattern, 'orbits');
    assert.equal(
      (await f.request('/me/settings', 'GET', undefined, alice.token)).body.appearance.pattern,
      'orbits',
    );
    assert.equal(saved.body.appearance.interfaceSize, 0);
    assert.equal(saved.body.privacy.showPersonalInfo, true);
    const conflict = await f.request(
      '/me/settings',
      'PATCH',
      { version: initial.version, appearance: { theme: 'sand' } },
      alice.token,
    );
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'SETTINGS_CONFLICT');
    assert.equal(
      (await f.request('/me/settings', 'GET', undefined, alice.token)).body.appearance.theme,
      'violet',
    );
    for (const body of [
      { appearance: { theme: 'unknown' } },
      { appearance: { pattern: 'unknown' } },
      { appearance: { textSize: -101 } },
      { appearance: { weight: 1.5 } },
      { privacy: { incomingDailyLimit: 0 } },
      { privacy: { incomingDailyLimit: 51 } },
      { privacy: { showAchievements: 'false' } },
      { privacy: { unexpected: true } },
    ]) {
      assert.equal(
        (await f.request('/me/settings', 'PATCH', { version: saved.body.version, ...body }, alice.token))
          .status,
        400,
      );
    }
    const races = await Promise.all(
      ['north', 'forest'].map((theme) =>
        f.request(
          '/me/settings',
          'PATCH',
          { version: saved.body.version, appearance: { theme } },
          alice.token,
        ),
      ),
    );
    assert.deepEqual(races.map((r) => r.status).sort(), [200, 409]);
  } finally {
    await f.close();
  }
});

test('profile visibility independently gates every section for guests and others while the owner and public discussions retain access', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('private-alice');
    const bob = await f.register('private-bob');
    await f.request('/me/profile', 'PATCH', { bio: 'Личная информация' }, alice.token);
    const observation = await f.request(
      '/objects',
      'POST',
      { title: 'Общая мысль', description: 'Размышление', tags: [], artifacts: [] },
      alice.token,
    );
    await f.request(
      `/objects/${observation.body.id}/reflexions`,
      'POST',
      { content: 'Публичный ответ' },
      alice.token,
    );
    const paths = {
      showPersonalInfo: 'reflection',
      showAchievements: 'achievements',
      showReflexions: 'reflexions',
      showInterlocutors: 'interlocutors',
    };
    let settings = (await f.request('/me/settings', 'GET', undefined, alice.token)).body;
    for (const [flag, path] of Object.entries(paths)) {
      settings = (
        await f.request(
          '/me/settings',
          'PATCH',
          { version: settings.version, privacy: { [flag]: false } },
          alice.token,
        )
      ).body;
      for (const token of [undefined, bob.token]) {
        const hidden = await f.request(`/users/${alice.user.id}/${path}`, 'GET', undefined, token);
        assert.equal(hidden.status, 403, flag);
        assert.equal(hidden.body.code, 'PROFILE_SECTION_PRIVATE');
        const profile = (await f.request(`/users/${alice.user.id}/profile`, 'GET', undefined, token)).body;
        assert.equal(profile.visibility[flag], false);
        assert.equal(profile.email, undefined);
        if (flag === 'showPersonalInfo') {
          assert.equal(profile.bio, undefined);
          assert.equal(profile.created_at, undefined);
        }
      }
      assert.equal(
        (await f.request(`/users/${alice.user.id}/${path}`, 'GET', undefined, alice.token)).status,
        200,
      );
      for (const [otherFlag, otherPath] of Object.entries(paths))
        if (otherFlag !== flag) {
          assert.equal((await f.request(`/users/${alice.user.id}/${otherPath}`)).status, 200);
        }
      settings = (
        await f.request(
          '/me/settings',
          'PATCH',
          { version: settings.version, privacy: { [flag]: true } },
          alice.token,
        )
      ).body;
    }
    const detail = (await f.request(`/objects/${observation.body.id}`)).body;
    assert.equal(detail.reflexions[0].content, 'Публичный ответ');
    assert.equal((await f.request(`/users/${alice.user.id}/reflexions`)).body[0].object_title, 'Общая мысль');
  } finally {
    await f.close();
  }
});

test('incoming invitations enforce an atomic quota including rejected invitations and reset at UTC midnight', async () => {
  const f = await fixture();
  try {
    const target = await f.register('invite-target');
    const senders = await Promise.all(['invite-one', 'invite-two', 'invite-three'].map(f.register));
    let settings = (await f.request('/me/settings', 'GET', undefined, target.token)).body;
    settings = (
      await f.request(
        '/me/settings',
        'PATCH',
        { version: settings.version, privacy: { incomingDailyLimit: 1 } },
        target.token,
      )
    ).body;
    const attempts = await Promise.all(
      senders.map((s) => f.request('/dialog-requests', 'POST', { targetUserId: target.user.id }, s.token)),
    );
    assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 429, 429]);
    const winnerIndex = attempts.findIndex((r) => r.status === 201);
    const requestId = attempts[winnerIndex]!.body.id;
    assert.equal(
      (
        await f.request(
          '/dialog-requests',
          'POST',
          { targetUserId: target.user.id },
          senders[winnerIndex]!.token,
        )
      ).status,
      409,
    );
    await f.request(`/dialog-requests/${requestId}/reject`, 'POST', {}, target.token);
    const remaining = senders.find((_, i) => i !== winnerIndex)!;
    assert.equal(
      (await f.request('/dialog-requests', 'POST', { targetUserId: target.user.id }, remaining.token)).status,
      429,
    );
    const quota = (await f.request('/me/settings', 'GET', undefined, target.token)).body.invitationUsage;
    assert.equal(quota.receivedToday, 1);
    assert.equal(quota.resetsAt, '2026-10-28T00:00:00.000Z');
    f.setNow(Date.parse('2026-10-28T00:00:00.000Z'));
    assert.equal(
      (await f.request('/dialog-requests', 'POST', { targetUserId: target.user.id }, remaining.token)).status,
      201,
    );
  } finally {
    await f.close();
  }
});

test('blocking new invitations preserves pending acceptance and accepted dialogue despite hidden interlocutors', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('dialog-alice');
    const bob = await f.register('dialog-bob');
    const eve = await f.register('dialog-eve');
    const invitation = await f.request(
      '/dialog-requests',
      'POST',
      { targetUserId: bob.user.id },
      alice.token,
    );
    const settings = (await f.request('/me/settings', 'GET', undefined, bob.token)).body;
    await f.request(
      '/me/settings',
      'PATCH',
      { version: settings.version, privacy: { allowInvitations: false, showInterlocutors: false } },
      bob.token,
    );
    const rejected = await f.request('/dialog-requests', 'POST', { targetUserId: bob.user.id }, eve.token);
    assert.equal(rejected.status, 403);
    assert.equal(rejected.body.code, 'INVITATIONS_DISABLED');
    assert.equal(
      (await f.request(`/dialog-requests/${invitation.body.id}/accept`, 'POST', {}, bob.token)).status,
      200,
    );
    const profile = (await f.request(`/users/${bob.user.id}/profile`, 'GET', undefined, alice.token)).body;
    assert.equal(profile.relationship, 'accepted');
    assert.equal(profile.visibility.showInterlocutors, false);
    assert.equal(
      (await f.request(`/users/${bob.user.id}/interlocutors`, 'GET', undefined, alice.token)).status,
      403,
    );
    assert.equal(
      (
        await f.request(
          '/messages',
          'POST',
          { toUserId: bob.user.id, content: 'Продолжаем беседу' },
          alice.token,
        )
      ).status,
      201,
    );
    assert.equal((await f.request(`/messages/${alice.user.id}`, 'GET', undefined, bob.token)).body.length, 1);
  } finally {
    await f.close();
  }
});

test('the largest incoming limit allows 50 requests, rejects the 51st, and duplicate races consume one slot', async () => {
  const f = await fixture();
  try {
    const target = await f.register('fifty-target');
    const settings = (await f.request('/me/settings', 'GET', undefined, target.token)).body;
    assert.equal(
      (
        await f.request(
          '/me/settings',
          'PATCH',
          { version: settings.version, privacy: { incomingDailyLimit: 50 } },
          target.token,
        )
      ).status,
      200,
    );
    const tokens: string[] = [];
    for (let index = 0; index < 51; index++) {
      const row = await f.db.run('INSERT INTO users (username,password) VALUES (?,?)', [
        `sender-${index}`,
        'not-a-usable-password',
      ]);
      tokens.push(jwt.sign({ id: row.lastID }, secret, { expiresIn: '1h' }));
    }
    const duplicates = await Promise.all(
      [0, 1].map(() => f.request('/dialog-requests', 'POST', { targetUserId: target.user.id }, tokens[0])),
    );
    assert.deepEqual(duplicates.map((r) => r.status).sort(), [201, 409]);
    for (let index = 1; index < 50; index++)
      assert.equal(
        (await f.request('/dialog-requests', 'POST', { targetUserId: target.user.id }, tokens[index])).status,
        201,
      );
    assert.equal(
      (await f.request('/dialog-requests', 'POST', { targetUserId: target.user.id }, tokens[50])).status,
      429,
    );
    assert.equal(
      (await f.request('/me/settings', 'GET', undefined, target.token)).body.invitationUsage.receivedToday,
      50,
    );
  } finally {
    await f.close();
  }
});
