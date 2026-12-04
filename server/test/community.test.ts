import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { createApplication } from './application-fixture.js';

async function fixture() {
  const service = await createApplication({
    allowUnverifiedRegistration: true,
    dbPath: ':memory:',
    jwtSecret: 'community-tests-secret-not-a-real-secret',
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
  async function register(username: string) {
    const result = await request('/auth/register', 'POST', {
      username,
      email: `${username}@example.test`,
      password: 'password123',
    });
    assert.equal(result.status, 201);
    return result.body as { user: { id: number }; token: string };
  }
  async function object(token: string, title = 'Момент внимания') {
    const result = await request('/objects', 'POST', { title }, token);
    assert.equal(result.status, 201);
    return result.body.id as number;
  }
  return { ...service, request, register, object };
}

test('optional philosophy, gender and interests persist, validate and obey profile information privacy', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('philosopher');
    const details = {
      philosophy: '  Философия Артура Шопенгауэра  ',
      gender: 'female',
      interests: ['История идей', '  Искусство  ', 'Наука'],
    };
    const updated = await f.request('/me/profile', 'PATCH', details, alice.token);
    assert.equal(updated.status, 200);
    assert.equal(updated.body.philosophy, details.philosophy.trim());
    assert.deepEqual(updated.body.interests, ['История идей', 'Искусство', 'Наука']);
    const publicProfile = (await f.request(`/users/${alice.user.id}/profile`)).body;
    assert.equal(publicProfile.philosophy, updated.body.philosophy);
    assert.equal(publicProfile.gender, 'female');
    assert.ok(publicProfile.created_at);
    for (const invalid of [
      { philosophy: 'я'.repeat(31) },
      { gender: 'unknown' },
      { interests: ['Раз два три'] },
      { interests: ['а', 'б', 'в', 'г', 'д', 'е'] },
      { interests: ['Этика', 'этика'] },
      { interests: [''] },
    ])
      assert.equal((await f.request('/me/profile', 'PATCH', invalid, alice.token)).status, 400);
    await f.request(
      '/me/settings',
      'PATCH',
      { version: 0, privacy: { showPersonalInfo: false } },
      alice.token,
    );
    const hidden = (await f.request(`/users/${alice.user.id}/profile`)).body;
    for (const key of ['philosophy', 'gender', 'interests', 'created_at', 'bio'])
      assert.equal(hidden[key], undefined);
    const owner = (await f.request(`/users/${alice.user.id}/profile`, 'GET', undefined, alice.token)).body;
    assert.equal(owner.philosophy, updated.body.philosophy);
    assert.equal((await f.request('/auth/me', 'GET', undefined, alice.token)).body.gender, 'female');
    const cleared = await f.request(
      '/me/profile',
      'PATCH',
      { philosophy: '', gender: null, interests: [] },
      alice.token,
    );
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.philosophy, '');
    assert.deepEqual(cleared.body.interests, []);
  } finally {
    await f.close();
  }
});

test('reflexions allow nested replies only within their observation and retain public thread authorship', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('author');
    const bob = await f.register('responder');
    const object = await f.object(alice.token);
    const other = await f.object(alice.token, 'Другая мысль');
    const root = await f.request(
      `/objects/${object}/reflexions`,
      'POST',
      { content: 'Первый вопрос' },
      alice.token,
    );
    assert.equal(root.status, 201);
    const reply = await f.request(
      `/objects/${object}/reflexions`,
      'POST',
      { content: 'Ответ на вопрос', parent_id: root.body.id },
      bob.token,
    );
    assert.equal(reply.status, 201);
    const nested = await f.request(
      `/objects/${object}/reflexions`,
      'POST',
      { content: 'Продолжение разговора', parent_id: reply.body.id },
      alice.token,
    );
    assert.equal(nested.status, 201);
    assert.equal(nested.body.parent_id, reply.body.id);
    assert.equal(
      (
        await f.request(
          `/objects/${other}/reflexions`,
          'POST',
          { content: 'Неверная ветка', parent_id: root.body.id },
          bob.token,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await f.request(
          `/objects/${object}/reflexions`,
          'POST',
          { content: 'Нет родителя', parent_id: 99999 },
          bob.token,
        )
      ).status,
      404,
    );
    assert.equal(
      (await f.request(`/objects/${object}/reflexions`, 'POST', { content: 'Гость' })).status,
      401,
    );
    const thread = (await f.request(`/objects/${object}`)).body.reflexions;
    assert.equal(thread.length, 3);
    assert.equal(thread.find((item: { id: number }) => item.id === reply.body.id).author_name, 'responder');
    assert.equal(thread.find((item: { id: number }) => item.id === root.body.id).parent_id, null);
  } finally {
    await f.close();
  }
});

test('each reflexion has one idempotent aware/chaotic vote per user, supports switching and removal', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('thinker');
    const bob = await f.register('reader');
    const object = await f.object(alice.token);
    const reply = await f.request(
      `/objects/${object}/reflexions`,
      'POST',
      { content: 'Стоит задуматься' },
      alice.token,
    );
    const path = `/reflexions/${reply.body.id}/react`;
    assert.equal((await f.request(path, 'POST', { type: 'aware' })).status, 401);
    assert.equal((await f.request(path, 'POST', { type: 'insane' }, bob.token)).status, 400);
    await Promise.all(Array.from({ length: 5 }, () => f.request(path, 'POST', { type: 'aware' }, bob.token)));
    let detail = (await f.request(`/objects/${object}`, 'GET', undefined, bob.token)).body;
    assert.deepEqual(detail.reflexions[0].reactions, { aware: 1 });
    assert.equal(detail.reflexions[0].my_reaction, 'aware');
    const changed = await f.request(path, 'POST', { type: 'chaotic' }, bob.token);
    assert.deepEqual(changed.body.reactions, { chaotic: 1 });
    const guest = (await f.request(`/objects/${object}`)).body.reflexions[0];
    assert.equal(guest.my_reaction, null);
    const removed = await f.request(path, 'POST', { type: null }, bob.token);
    assert.deepEqual(removed.body.reactions, {});
    assert.equal(
      (await f.request('/reflexions/99999/react', 'POST', { type: 'aware' }, bob.token)).status,
      404,
    );
  } finally {
    await f.close();
  }
});

test('saved posts and rated posts/replies form private paginated libraries isolated by account', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('collector');
    const bob = await f.register('otherReader');
    const first = await f.object(bob.token);
    const second = await f.object(bob.token, 'Вторая мысль');
    for (let attempt = 0; attempt < 2; attempt++)
      assert.equal(
        (await f.request(`/objects/${first}/save`, 'POST', { saved: true }, alice.token)).status,
        200,
      );
    await f.request(`/objects/${second}/save`, 'POST', { saved: true }, alice.token);
    const one = await f.request('/me/library?section=saved&limit=1', 'GET', undefined, alice.token);
    assert.equal(one.status, 200);
    assert.equal(one.body.items.length, 1);
    assert.equal(one.body.hasMore, true);
    const two = (await f.request('/me/library?section=saved&limit=1&offset=1', 'GET', undefined, alice.token))
      .body;
    assert.equal(two.items.length, 1);
    assert.notEqual(one.body.items[0].observation.id, two.items[0].observation.id);
    assert.equal(two.hasMore, false);
    assert.equal((await f.request(`/objects/${first}`, 'GET', undefined, alice.token)).body.is_saved, true);
    assert.equal((await f.request(`/objects/${first}`, 'GET', undefined, bob.token)).body.is_saved, false);
    assert.deepEqual(
      (await f.request('/me/library?section=saved', 'GET', undefined, bob.token)).body.items,
      [],
    );
    assert.equal((await f.request('/me/library?section=saved')).status, 401);
    await f.request(`/objects/${first}/react`, 'POST', { type: 'aware' }, alice.token);
    const reply = await f.request(
      `/objects/${first}/reflexions`,
      'POST',
      { content: 'Хорошее замечание' },
      bob.token,
    );
    await f.request(`/reflexions/${reply.body.id}/react`, 'POST', { type: 'aware' }, alice.token);
    const aware = (await f.request('/me/library?section=aware', 'GET', undefined, alice.token)).body;
    assert.deepEqual(aware.items.map((item: { kind: string }) => item.kind).sort(), [
      'observation',
      'reflexion',
    ]);
    await f.request(`/objects/${first}/save`, 'POST', { saved: false }, alice.token);
    assert.equal(
      (await f.request('/me/library?section=saved', 'GET', undefined, alice.token)).body.items.length,
      1,
    );
  } finally {
    await f.close();
  }
});
