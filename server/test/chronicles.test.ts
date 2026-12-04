import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createApplication } from './application-fixture.js';
import { Database } from '../src/db.js';
import {
  CHRONICLE_DAY,
  CHRONICLE_WEEK,
  chroniclePhase,
  type ChronicleCurrent,
  type ChronicleManagement,
} from '../../shared/chronicles.js';

async function fixture() {
  let clock = Date.UTC(2026, 9, 30, 12);
  const app = await createApplication({
    allowUnverifiedRegistration: true,
    dbPath: ':memory:',
    jwtSecret: 'chronicles-test-secret',
    now: () => clock,
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const address = app.server.address();
  if (!address || typeof address === 'string') throw new Error('No address');
  async function request(path: string, method = 'GET', body?: unknown, token?: string) {
    const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  }
  async function register(name: string) {
    const result = await request('/auth/register', 'POST', {
      email: `${name}@example.test`,
      username: name,
      password: 'password123',
    });
    assert.equal(result.status, 201);
    return result.body as { token: string; user: { id: number } };
  }
  return {
    ...app,
    request,
    register,
    advance: (ms: number) => {
      clock += ms;
    },
    time: () => clock,
  };
}

test('topic proposals open exactly after voting, are private, atomic and limited to one per weekly discussion', async () => {
  const f = await fixture();
  try {
    const user = await f.register('proposer');
    const other = await f.register('another');
    const submit = () =>
      f.request(
        '/chronicles/topic-suggestions',
        'POST',
        {
          title: 'Как понять другого человека?',
          description: 'Где заканчивается понимание и начинается проекция собственных взглядов?',
        },
        user.token,
      );
    assert.equal((await f.request('/me/topic-suggestion')).status, 401);
    await f.request('/chronicles/current');
    assert.equal((await submit()).body.code, 'SUGGESTIONS_CLOSED');
    f.advance(CHRONICLE_DAY - 1);
    assert.equal((await submit()).status, 409);
    f.advance(1);
    const results = await Promise.all([submit(), submit()]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    const mine = (await f.request('/me/topic-suggestion', 'GET', undefined, user.token)).body;
    assert.equal(mine.closesAt - mine.opensAt, 6 * CHRONICLE_DAY);
    assert.ok(mine.suggestion);
    assert.equal(
      (await f.request('/me/topic-suggestion', 'GET', undefined, other.token)).body.suggestion,
      null,
    );
    assert.equal((await f.request('/admin/topic-suggestions', 'GET', undefined, user.token)).status, 403);
    f.advance(6 * CHRONICLE_DAY - 1);
    assert.equal((await submit()).body.code, 'TOPIC_ALREADY_SUGGESTED');
    f.advance(1);
    assert.equal((await submit()).body.code, 'SUGGESTIONS_CLOSED');
    f.advance(CHRONICLE_DAY);
    assert.equal((await submit()).status, 201);
  } finally {
    await f.close();
  }
});

test('exact 24/144 hour boundaries and tie rule; votes can change without duplication', async () => {
  const f = await fixture();
  try {
    const first = (await f.request('/chronicles/current')).body as ChronicleCurrent;
    assert.equal(first.current.options.length, 5);
    assert.equal(first.current.votingEndsAt - first.current.startsAt, CHRONICLE_DAY);
    assert.equal(first.current.endsAt - first.current.votingEndsAt, 6 * CHRONICLE_DAY);
    const a = await f.register('reader');
    const b = await f.register('writer');
    const round = first.current;
    const vote = (optionId: number, token = a.token) =>
      f.request(`/chronicles/${round.id}/vote`, 'POST', { optionId }, token);
    assert.equal((await vote(round.options[0]!.id, '')).status, 401);
    assert.equal((await vote(99999)).status, 400);
    await Promise.all(Array.from({ length: 8 }, () => vote(round.options[1]!.id)));
    let current = (await f.request('/chronicles/current', 'GET', undefined, a.token))
      .body as ChronicleCurrent;
    assert.equal(current.current.totalVotes, 1);
    assert.equal(current.current.myVote, round.options[1]!.id);
    await vote(round.options[0]!.id);
    await vote(round.options[1]!.id, b.token);
    f.advance(CHRONICLE_DAY - 1);
    assert.equal((await vote(round.options[0]!.id)).status, 200);
    f.advance(1);
    assert.equal((await vote(round.options[2]!.id)).status, 409);
    current = (await f.request('/chronicles/current')).body;
    assert.equal(current.current.phase, 'discussion');
    assert.equal(current.current.winnerId, round.options[0]!.id);
    assert.ok(current.current.observationId);
    const again = (await f.request('/chronicles/current')).body as ChronicleCurrent;
    assert.equal(again.current.observationId, current.current.observationId);
    assert.equal((await f.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM objects'))?.n, 1);
    assert.equal(current.current.myVote, null);
    assert.equal((await f.request('/objects')).body.length, 0);
    assert.equal((await f.request('/objects?tag=%D1%85%D1%80%D0%BE%D0%BD%D0%B8%D0%BA%D0%B8')).body.length, 1);
    assert.equal(
      (await f.request(`/objects?q=${encodeURIComponent(round.options[0]!.title)}`)).body.length,
      1,
    );
  } finally {
    await f.close();
  }
});

test('archive freezes replies and both kinds of ratings, but keeps reading and saving', async () => {
  const f = await fixture();
  try {
    await f.request('/chronicles/current');
    const a = await f.register('reader');
    f.advance(CHRONICLE_DAY);
    const round = ((await f.request('/chronicles/current')).body as ChronicleCurrent).current;
    const objectPath = `/objects/${round.observationId}`;
    const parent = await f.request(`${objectPath}/reflexions`, 'POST', { content: 'Первое мнение' }, a.token);
    const child = await f.request(
      `${objectPath}/reflexions`,
      'POST',
      { content: 'Ответ', parent_id: parent.body.id },
      a.token,
    );
    assert.equal(child.status, 201);
    await f.request(`${objectPath}/react`, 'POST', { type: 'aware' }, a.token);
    await f.request(`/reflexions/${child.body.id}/react`, 'POST', { type: 'chaotic' }, a.token);
    f.advance(6 * CHRONICLE_DAY - 1);
    assert.equal(
      (await f.request(`${objectPath}/reflexions`, 'POST', { content: 'На границе' }, a.token)).status,
      201,
    );
    f.advance(1);
    // No GET/timer is needed to enforce the deadline.
    for (const [path, body] of [
      [`${objectPath}/reflexions`, { content: 'Поздний ответ', parent_id: child.body.id }],
      [`${objectPath}/react`, { type: null }],
      [`/reflexions/${child.body.id}/react`, { type: 'aware' }],
    ] as const) {
      const result = await f.request(path, 'POST', body, a.token);
      assert.equal(result.status, 409);
      assert.equal(result.body.code, 'CHRONICLE_CLOSED');
    }
    assert.equal((await f.request(`${objectPath}/save`, 'POST', { saved: true }, a.token)).status, 200);
    const archive = (await f.request('/chronicles')).body;
    assert.equal(archive.items.length, 1);
    assert.equal(archive.items[0].phase, 'archived');
    assert.equal(archive.items[0].reflexionCount, 3);
    const detail = (await f.request(objectPath)).body;
    assert.equal(detail.reactions.aware, 1);
    assert.equal(detail.reflexions.find((r: { id: number }) => r.id === child.body.id).reactions.chaotic, 1);
    assert.equal(detail.chronicle.endsAt, f.time());
    const next = ((await f.request('/chronicles/current')).body as ChronicleCurrent).current;
    assert.equal(next.phase, 'voting');
    assert.equal(next.startsAt, round.endsAt);
  } finally {
    await f.close();
  }
});

test('curator plan is private, versioned, exactly five topics, and only affects the next week', async () => {
  const f = await fixture();
  try {
    const a = await f.register('curator');
    const b = await f.register('ordinary');
    assert.equal((await f.request('/chronicles/manage')).status, 401);
    assert.equal((await f.request('/chronicles/manage', 'GET', undefined, b.token)).status, 403);
    await f.db.run('INSERT INTO chronicle_curators(user_id) VALUES(?)', [a.user.id]);
    const original = ((await f.request('/chronicles/current')).body as ChronicleCurrent).current;
    const plan = (await f.request('/chronicles/manage', 'GET', undefined, a.token))
      .body as ChronicleManagement;
    const topics = plan.topics.map((t, i) => ({ ...t, title: `Своя тема ${i + 1}` }));
    assert.equal(
      (
        await f.request(
          '/chronicles/manage',
          'PATCH',
          { version: plan.version, topics: topics.slice(0, 4) },
          a.token,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await f.request(
          '/chronicles/manage',
          'PATCH',
          { version: plan.version, topics: Array(5).fill(topics[0]) },
          a.token,
        )
      ).status,
      400,
    );
    const results = await Promise.all(
      Array.from({ length: 2 }, () =>
        f.request('/chronicles/manage', 'PATCH', { version: plan.version, topics }, a.token),
      ),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      ((await f.request('/chronicles/current')).body as ChronicleCurrent).current.options[0]!.title,
      original.options[0]!.title,
    );
    f.advance(CHRONICLE_WEEK);
    const next = ((await f.request('/chronicles/current')).body as ChronicleCurrent).current;
    assert.deepEqual(
      next.options.map((o) => o.title),
      topics.map((t) => t.title),
    );
    assert.equal(
      (await f.request(`/chronicles/${next.id}/vote`, 'POST', { optionId: original.options[0]!.id }, a.token))
        .status,
      400,
    );
  } finally {
    await f.close();
  }
});

test('an editor left open across a new week cannot silently schedule its draft for a different week', async () => {
  const f = await fixture();
  try {
    const curator = await f.register('editor');
    await f.db.run('INSERT INTO chronicle_curators(user_id) VALUES(?)', [curator.user.id]);
    const old = (await f.request('/chronicles/manage', 'GET', undefined, curator.token))
      .body as ChronicleManagement;
    f.advance(CHRONICLE_WEEK);
    const result = await f.request(
      '/chronicles/manage',
      'PATCH',
      { version: old.version, topics: old.topics },
      curator.token,
    );
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'CHRONICLE_CONFLICT');
    const fresh = (await f.request('/chronicles/manage', 'GET', undefined, curator.token))
      .body as ChronicleManagement;
    assert.equal(fresh.nextStartsAt, old.nextStartsAt + CHRONICLE_WEEK);
    assert.ok(fresh.version > old.version);
    assert.equal(fresh.custom, false);
  } finally {
    await f.close();
  }
});

test('offline catch-up retains the anchor, archives existing discussion and skips invented weeks', async () => {
  const f = await fixture();
  try {
    const original = ((await f.request('/chronicles/current')).body as ChronicleCurrent).current;
    f.advance(3 * CHRONICLE_WEEK + 2 * CHRONICLE_DAY);
    const current = ((await f.request('/chronicles/current')).body as ChronicleCurrent).current;
    assert.equal(current.number, 4);
    assert.equal(current.phase, 'discussion');
    assert.equal(current.startsAt, original.startsAt + 3 * CHRONICLE_WEEK);
    assert.equal((await f.request('/chronicles')).body.items.length, 1);
    assert.equal((await f.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM chronicle_rounds'))?.n, 2);
  } finally {
    await f.close();
  }
});

test('transaction rollback cannot swallow another request; reads cannot see uncommitted votes', async () => {
  const db = await Database.open(':memory:');
  try {
    let release!: () => void;
    let entered!: () => void;
    const ready = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transaction = db.transaction(async () => {
      await db.run("INSERT INTO users(username,password) VALUES('rolled back','hash')");
      entered();
      await gate;
      throw new Error('Rollback');
    });
    const rejected = assert.rejects(transaction, /Rollback/);
    await ready;
    const outside = db.run("INSERT INTO users(username,password) VALUES('preserved','hash')");
    const read = db.all<{ username: string }>('SELECT username FROM users');
    release();
    await rejected;
    await outside;
    assert.equal(
      (await read).some((row) => row.username === 'rolled back'),
      false,
    );
    assert.deepEqual(await db.all('SELECT username FROM users'), [{ username: 'preserved' }]);
  } finally {
    await db.close();
  }
});

test('phase calculation uses exact half-open intervals', () => {
  assert.equal(chroniclePhase(CHRONICLE_DAY - 1, CHRONICLE_DAY, CHRONICLE_WEEK), 'voting');
  assert.equal(chroniclePhase(CHRONICLE_DAY, CHRONICLE_DAY, CHRONICLE_WEEK), 'discussion');
  assert.equal(chroniclePhase(CHRONICLE_WEEK, CHRONICLE_DAY, CHRONICLE_WEEK), 'archived');
});
