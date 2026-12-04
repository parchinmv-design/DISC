import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createApplication } from './application-fixture.js';
import { grantOwner } from '../src/owner.js';
import { io } from 'socket.io-client';

async function fixture() {
  let now = Date.now();
  const service = await createApplication({
    dbPath: ':memory:',
    jwtSecret: 'admin-test-only-secret-that-is-long-enough',
    allowUnverifiedRegistration: true,
    now: () => now,
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  const address = service.server.address();
  assert.ok(address && typeof address !== 'string');
  const request = async (path: string, method = 'GET', body?: unknown, token?: string, cookie?: string) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: response.status,
      body: await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
      setCookie: response.headers.get('set-cookie'),
    };
  };
  const register = async (name: string) =>
    (
      await request('/auth/register', 'POST', {
        username: name,
        email: name + '@example.test',
        password: 'Password-12345',
      })
    ).body;
  const owner = await register('owner');
  const user = await register('reader');
  await service.db.run('INSERT INTO site_owner(id,user_id) VALUES(1,?)', [owner.user.id]);
  const unlock = () => request('/admin/unlock', 'POST', { password: 'Password-12345' }, owner.token);
  return {
    ...service,
    request,
    owner,
    user,
    unlock,
    url: `http://127.0.0.1:${address.port}`,
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}
test('owner access is independent of reputation; fresh password, bound HttpOnly cookie, expiry and revocation are enforced', async () => {
  const f = await fixture();
  try {
    assert.equal((await f.request('/admin/access')).status, 401);
    await f.db.run("UPDATE users SET role='admin' WHERE id=?", [f.user.user.id]);
    assert.equal((await f.request('/admin/access', 'GET', undefined, f.user.token)).status, 403);
    assert.equal((await f.request('/admin/access', 'GET', undefined, f.owner.token)).body.unlocked, false);
    assert.equal(
      (await f.request('/admin/unlock', 'POST', { password: 'wrong' }, f.owner.token)).status,
      403,
    );
    const unlocked = await f.unlock();
    assert.equal(unlocked.status, 200);
    assert.ok(unlocked.cookie);
    assert.match(unlocked.setCookie!, /HttpOnly/);
    assert.match(unlocked.setCookie!, /SameSite=Strict/);
    assert.match(unlocked.setCookie!, /Path=\/api\/admin/);
    assert.equal(
      (await f.request('/admin/access', 'GET', undefined, f.owner.token, unlocked.cookie)).body.unlocked,
      true,
    );
    assert.equal(
      (await f.request('/admin/access', 'GET', undefined, f.user.token, unlocked.cookie)).status,
      403,
    );
    f.advance(30 * 60_000);
    assert.equal(
      (await f.request('/admin/access', 'GET', undefined, f.owner.token, unlocked.cookie)).body.unlocked,
      false,
    );
    const again = await f.unlock();
    await f.db.run('DELETE FROM site_owner WHERE id=1');
    assert.equal(
      (await f.request('/admin/access', 'GET', undefined, f.owner.token, again.cookie)).status,
      403,
    );
  } finally {
    await f.close();
  }
});

test('permanent deletion of a chronicle does not republish it; failed audit rolls the entire mutation back', async () => {
  const f = await fixture();
  try {
    const current = (await f.request('/chronicles/current')).body.current;
    f.advance(86_400_000);
    await f.chronicles.tick();
    const round = (await f.request('/chronicles/current')).body.current;
    assert.equal(round.id, current.id);
    assert.ok(round.observationId);
    const cookie = (await f.unlock()).cookie;
    const run = f.db.run.bind(f.db);
    f.db.run = async (sql, ...args) => {
      if (sql.startsWith('INSERT INTO admin_audit')) throw new Error('Simulated audit failure');
      return run(sql, ...args);
    };
    assert.equal(
      (
        await f.request(
          `/admin/objects/${round.observationId}`,
          'PATCH',
          { closed: true, reason: 'Должен быть откат' },
          f.owner.token,
          cookie,
        )
      ).status,
      500,
    );
    assert.equal((await f.request('/objects/' + round.observationId)).body.closed, false);
    f.db.run = run;
    assert.equal(
      (
        await f.request(
          `/admin/objects/${round.observationId}`,
          'DELETE',
          { confirmation: 'УДАЛИТЬ', reason: 'Удалить обсуждение' },
          f.owner.token,
          cookie,
        )
      ).status,
      200,
    );
    await f.chronicles.tick();
    assert.equal((await f.request('/chronicles/current')).body.current.observationId, null);
    assert.equal((await f.request('/objects/' + round.observationId)).status, 404);
  } finally {
    await f.close();
  }
});

test('blocking disconnects an existing private socket and refuses reconnects; owner bootstrap pins identity', async () => {
  const f = await fixture();
  const socket = io(f.url, { auth: { token: f.user.token }, transports: ['websocket'], reconnection: false });
  try {
    await once(socket, 'connect');
    const disconnected = once(socket, 'disconnect');
    const cookie = (await f.unlock()).cookie;
    assert.equal(
      (
        await f.request(
          `/admin/users/${f.user.user.id}/restriction`,
          'PUT',
          { kind: 'blocked', reason: 'Проверка блокировки', until: null },
          f.owner.token,
          cookie,
        )
      ).status,
      200,
    );
    await disconnected;
    assert.equal(socket.connected, false);
    const denied = once(socket, 'connect_error');
    socket.connect();
    await denied;
    await assert.rejects(grantOwner(f.db, f.owner.user.id, 'wrong'), /не совпадает/);
    await f.db.run('UPDATE users SET email_verified_at=? WHERE id=?', [
      new Date().toISOString(),
      f.user.user.id,
    ]);
    await assert.rejects(grantOwner(f.db, f.user.user.id, 'reader'), /уже назначен/);
    await f.db.run('UPDATE users SET email_verified_at=? WHERE id=?', [
      new Date().toISOString(),
      f.owner.user.id,
    ]);
    await grantOwner(f.db, f.owner.user.id, 'owner');
    assert.equal(
      (await f.db.get<{ user_id: number }>('SELECT user_id FROM site_owner WHERE id=1'))!.user_id,
      f.owner.user.id,
    );
  } finally {
    socket.disconnect();
    await f.close();
  }
});

test('owner moderation is transactional: pin, close, comment tombstone, permanent post deletion and immutable content-free audit', async () => {
  const f = await fixture();
  try {
    const cookie = (await f.unlock()).cookie;
    const admin = (path: string, method = 'GET', body?: unknown) =>
      f.request('/admin' + path, method, body, f.owner.token, cookie);
    const post = (
      await f.request(
        '/objects',
        'POST',
        { title: 'Unique post', description: 'Private deleted body' },
        f.user.token,
      )
    ).body;
    const parent = (
      await f.request(`/objects/${post.id}/reflexions`, 'POST', { content: 'Erased comment' }, f.user.token)
    ).body;
    const child = (
      await f.request(
        `/objects/${post.id}/reflexions`,
        'POST',
        { content: 'Retained child', parent_id: parent.id },
        f.owner.token,
      )
    ).body;
    assert.equal(
      (
        await f.request(
          `/admin/objects/${post.id}`,
          'DELETE',
          { confirmation: 'УДАЛИТЬ', reason: 'test' },
          f.user.token,
          cookie,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await f.request(
          `/admin/objects/${post.id}`,
          'DELETE',
          { confirmation: 'УДАЛИТЬ', reason: 'test' },
          f.owner.token,
        )
      ).body.code,
      'ADMIN_UNLOCK_REQUIRED',
    );
    assert.equal(
      (
        await admin(`/objects/${post.id}`, 'PATCH', {
          pinned: true,
          closed: true,
          reason: 'Закрыть обсуждение',
        })
      ).status,
      200,
    );
    const closed = (await f.request(`/objects/${post.id}`)).body;
    assert.equal(closed.closed, true);
    assert.equal(closed.pinned, true);
    for (const [path, body] of [
      [`/objects/${post.id}/reflexions`, { content: 'No' }],
      [`/objects/${post.id}/react`, { type: 'aware' }],
      [`/reflexions/${child.id}/react`, { type: 'aware' }],
    ] as const)
      assert.equal((await f.request(path, 'POST', body, f.user.token)).body.code, 'DISCUSSION_CLOSED');
    assert.equal(
      (await f.request(`/objects/${post.id}/save`, 'POST', { saved: true }, f.user.token)).status,
      200,
    );
    assert.equal(
      (await admin(`/objects/${post.id}`, 'PATCH', { closed: false, reason: 'Продолжить обсуждение' }))
        .status,
      200,
    );
    assert.equal(
      (
        await admin(`/reflexions/${parent.id}`, 'DELETE', {
          confirmation: 'УДАЛИТЬ',
          reason: 'Нарушение правил',
        })
      ).status,
      200,
    );
    const detail = (await f.request(`/objects/${post.id}`)).body;
    assert.equal(detail.reflexions.find((r: { id: number }) => r.id === parent.id).content, '');
    assert.equal(detail.reflexions.find((r: { id: number }) => r.id === parent.id).removed, true);
    assert.equal(detail.reflexions.find((r: { id: number }) => r.id === child.id).content, 'Retained child');
    assert.equal(
      (
        await f.request(
          `/objects/${post.id}/reflexions`,
          'POST',
          { content: 'No', parent_id: parent.id },
          f.user.token,
        )
      ).status,
      409,
    );
    assert.equal((await admin(`/objects/${post.id}`, 'DELETE', { reason: 'Нарушение правил' })).status, 400);
    assert.equal(
      (await admin(`/objects/${post.id}`, 'DELETE', { confirmation: 'УДАЛИТЬ', reason: 'Нарушение правил' }))
        .status,
      200,
    );
    assert.equal((await f.request(`/objects/${post.id}`)).status, 404);
    assert.equal(
      (await f.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM reflexions WHERE object_id=?', [post.id]))!.n,
      0,
    );
    assert.equal(
      (await f.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM saved_objects WHERE object_id=?', [post.id]))!
        .n,
      0,
    );
    const audit = await admin('/audit');
    assert.equal(audit.status, 200);
    assert.ok(!JSON.stringify(audit.body).includes('Erased comment'));
    assert.ok(!JSON.stringify(audit.body).includes('Private deleted body'));
    assert.equal((await admin('/objects?q=Unique')).body.total, 0);
    assert.equal((await admin('/overview')).status, 200);
    const users = (await admin('/users')).body;
    assert.ok(users.items.every((u: object) => !('password' in u) && !('email' in u)));
  } finally {
    await f.close();
  }
});

test('admin search ignores Cyrillic case and treats SQL pattern characters literally', async () => {
  const f = await fixture();
  try {
    const cookie = (await f.unlock()).cookie;
    const title = 'Философия_100%';
    const post = (await f.request('/objects', 'POST', { title }, f.user.token)).body;
    const search = async (q: string) => {
      const result = await f.request(
        '/admin/objects?q=' + encodeURIComponent(q),
        'GET',
        undefined,
        f.owner.token,
        cookie,
      );
      assert.equal(result.status, 200);
      return result.body;
    };
    assert.equal((await search('ФИЛОСОФИЯ')).items[0].id, post.id);
    assert.equal((await search('_100%')).total, 1);
    assert.equal((await search('ФилософияX100')).total, 0);
    assert.equal((await search('\\')).total, 0);
  } finally {
    await f.close();
  }
});

test('bans apply to existing sessions, expire at the exact boundary, can be lifted, and cannot target owner', async () => {
  const f = await fixture();
  try {
    const cookie = (await f.unlock()).cookie;
    const admin = (path: string, method = 'GET', body?: unknown) =>
      f.request('/admin' + path, method, body, f.owner.token, cookie);
    assert.equal(
      (
        await admin(`/users/${f.owner.user.id}/restriction`, 'PUT', {
          kind: 'blocked',
          reason: 'Self block',
          until: null,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await admin(`/users/${f.user.user.id}/restriction`, 'PUT', {
          kind: 'publishing',
          reason: 'Нарушение правил',
          until: null,
        })
      ).status,
      200,
    );
    assert.equal(
      (await f.request('/objects', 'POST', { title: 'Denied' }, f.user.token)).body.code,
      'PUBLISHING_RESTRICTED',
    );
    assert.equal((await f.request('/auth/me', 'GET', undefined, f.user.token)).status, 200);
    assert.equal(
      (await admin(`/users/${f.user.user.id}/restriction`, 'DELETE', { reason: 'Ограничение снято' })).status,
      200,
    );
    const until = new Date(f.now() + 86_400_000).toISOString();
    assert.equal(
      (
        await admin(`/users/${f.user.user.id}/restriction`, 'PUT', {
          kind: 'blocked',
          reason: 'На сутки',
          until,
        })
      ).status,
      200,
    );
    assert.equal((await f.request('/auth/me', 'GET', undefined, f.user.token)).body.code, 'ACCOUNT_BLOCKED');
    assert.equal(
      (await f.request('/auth/login', 'POST', { email: 'reader@example.test', password: 'Password-12345' }))
        .body.code,
      'ACCOUNT_BLOCKED',
    );
    f.advance(86_400_000);
    assert.equal((await f.request('/auth/me', 'GET', undefined, f.user.token)).status, 200);
    assert.equal((await f.request('/objects', 'POST', { title: 'Allowed' }, f.user.token)).status, 201);
  } finally {
    await f.close();
  }
});

test('only the unlocked owner reviews topic suggestions; publication restrictions also prevent proposals', async () => {
  const f = await fixture();
  try {
    await f.request('/chronicles/current');
    f.advance(86_400_000);
    const proposal = {
      title: 'Что делает мысль самостоятельной?',
      description: 'Можно ли отделить свой взгляд от взглядов окружающих?',
    };
    assert.equal(
      (await f.request('/chronicles/topic-suggestions', 'POST', proposal, f.user.token)).status,
      201,
    );
    assert.equal(
      (await f.request('/admin/topic-suggestions', 'GET', undefined, f.owner.token)).body.code,
      'ADMIN_UNLOCK_REQUIRED',
    );
    const cookie = (await f.unlock()).cookie;
    const admin = (path: string, method = 'GET', body?: unknown) =>
      f.request('/admin' + path, method, body, f.owner.token, cookie);
    const page = (await admin('/topic-suggestions')).body;
    assert.equal(page.total, 1);
    assert.equal(page.items[0].title, proposal.title);
    assert.ok(!('email' in page.items[0]));
    assert.equal(
      (await admin('/topic-suggestions/' + page.items[0].id, 'PATCH', { status: 'reviewed' })).status,
      200,
    );
    assert.equal((await admin('/topic-suggestions')).body.total, 0);
    assert.equal((await admin('/topic-suggestions?status=reviewed')).body.total, 1);
    await admin('/users/' + f.user.user.id + '/restriction', 'PUT', {
      kind: 'publishing',
      reason: 'Проверка ограничения',
      until: null,
    });
    assert.equal(
      (await f.request('/chronicles/topic-suggestions', 'POST', proposal, f.user.token)).body.code,
      'PUBLISHING_RESTRICTED',
    );
  } finally {
    await f.close();
  }
});

test('reports are private, deduplicated and rate limited; announcement updates use optimistic locking', async () => {
  const f = await fixture();
  try {
    const cookie = (await f.unlock()).cookie;
    const admin = (path: string, method = 'GET', body?: unknown) =>
      f.request('/admin' + path, method, body, f.owner.token, cookie);
    const report = {
      target_type: 'user',
      target_id: f.owner.user.id,
      reason: 'Спам',
      details: 'Проверьте пожалуйста',
    };
    const simultaneous = await Promise.all([
      f.request('/reports', 'POST', report, f.user.token),
      f.request('/reports', 'POST', report, f.user.token),
    ]);
    assert.deepEqual(simultaneous.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await f.request('/admin/reports', 'GET', undefined, f.user.token)).status, 403);
    const list = (await admin('/reports')).body;
    assert.equal(list.total, 1);
    assert.equal(
      (
        await admin('/reports/' + list.items[0].id, 'PATCH', {
          status: 'dismissed',
          resolution: 'Нарушений не обнаружено',
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await admin('/reports/' + list.items[0].id, 'PATCH', {
          status: 'resolved',
          resolution: 'Повторная обработка',
        })
      ).status,
      409,
    );
    for (let index = 0; index < 4; index++) {
      const post = (await f.request('/objects', 'POST', { title: 'Report target ' + index }, f.owner.token))
        .body;
      assert.equal(
        (
          await f.request(
            '/reports',
            'POST',
            { ...report, target_type: 'object', target_id: post.id },
            f.user.token,
          )
        ).status,
        201,
      );
    }
    assert.equal((await f.request('/reports', 'POST', report, f.user.token)).status, 429);
    assert.equal((await f.request('/announcement')).body.announcement, null);
    const announce = (await admin('/announcement')).body;
    const updates = await Promise.all([
      admin('/announcement', 'PATCH', { ...announce, title: 'CSID', body: 'Наше объявление', active: true }),
      admin('/announcement', 'PATCH', { ...announce, title: 'Other', body: 'Other', active: true }),
    ]);
    assert.deepEqual(updates.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await f.request('/announcement')).body.announcement.active, true);
    assert.equal((await admin('/chronicles')).status, 200);
    assert.equal(
      (await f.request('/chronicles/manage', 'GET', undefined, f.owner.token)).body.code,
      'ADMIN_UNLOCK_REQUIRED',
    );
  } finally {
    await f.close();
  }
});
