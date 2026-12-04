import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createApplication } from './application-fixture.js';
import { Database } from '../src/db.js';
import { DatabaseInvitationStore, DatabaseSettingsStore } from '../src/account-store.js';
import { SettingsService } from '../src/settings.js';
import { InvitationService } from '../src/invitations.js';

test('account and settings survive closing the application and signing in to the reopened database', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-settings-persistence-'));
  const options = {
    allowUnverifiedRegistration: true,
    dbPath: join(directory, 'disc.db'),
    jwtSecret: 'durability-test-only-secret',
  };
  let app = await createApplication(options);
  async function start() {
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    const address = app.server.address();
    assert.ok(address && typeof address !== 'string');
    return async (path: string, method: string, body?: unknown, token?: string) => {
      const response = await fetch(`http://127.0.0.1:${address.port}/api${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert.ok(response.ok, `${method} ${path}: ${response.status}`);
      return response.json();
    };
  }
  try {
    let request = await start();
    const account = await request('/auth/register', 'POST', {
      username: 'durable-user',
      email: 'Durable@Example.Test',
      password: 'password123',
    });
    await request(
      '/me/profile',
      'PATCH',
      {
        bio: 'Сохраняем мысль.',
        philosophy: 'Даосизм',
        gender: 'male',
        interests: ['История идей', 'Природа'],
      },
      account.token,
    );
    const observation = await request('/objects', 'POST', { title: 'Устойчивая мысль' }, account.token);
    const reflection = await request(
      `/objects/${observation.id}/reflexions`,
      'POST',
      { content: 'Первый взгляд' },
      account.token,
    );
    const reply = await request(
      `/objects/${observation.id}/reflexions`,
      'POST',
      { content: 'Продолжение', parent_id: reflection.id },
      account.token,
    );
    await request(`/reflexions/${reply.id}/react`, 'POST', { type: 'aware' }, account.token);
    await request(`/objects/${observation.id}/save`, 'POST', { saved: true }, account.token);
    const saved = await request(
      '/me/settings',
      'PATCH',
      {
        version: 0,
        appearance: { theme: 'forest', font: 'onest', weight: -100, textSize: 100, pattern: 'waves' },
        privacy: { showPersonalInfo: false, incomingDailyLimit: 50 },
      },
      account.token,
    );
    await app.close();
    app = await createApplication(options);
    request = await start();
    const login = await request('/auth/login', 'POST', {
      email: 'durable@example.test',
      password: 'password123',
    });
    assert.equal(login.user.id, account.user.id);
    assert.equal(login.user.bio, 'Сохраняем мысль.');
    assert.equal(login.user.philosophy, 'Даосизм');
    assert.equal(login.user.gender, 'male');
    assert.deepEqual(login.user.interests, ['История идей', 'Природа']);
    const library = await request('/me/library?section=saved', 'GET', undefined, login.token);
    assert.equal(library.items[0].observation.id, observation.id);
    const thread = await request(`/objects/${observation.id}`, 'GET', undefined, login.token);
    assert.equal(thread.reflexions.find((r: { id: number }) => r.id === reply.id).parent_id, reflection.id);
    assert.equal(thread.reflexions.find((r: { id: number }) => r.id === reply.id).my_reaction, 'aware');
    const restored = await request('/me/settings', 'GET', undefined, login.token);
    assert.deepEqual(restored.appearance, saved.appearance);
    assert.equal(restored.appearance.pattern, 'waves');
    assert.deepEqual(restored.privacy, saved.privacy);
    assert.equal(restored.version, saved.version);
    // The stable ID and persisted JWT secret also preserve an existing session.
    assert.equal((await request('/auth/me', 'GET', undefined, account.token)).id, account.user.id);
  } finally {
    await app.close();
    await rm(directory, { recursive: true });
  }
});

test('quota guards and settings versions remain atomic across separate SQLite connections', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-settings-connections-'));
  const path = join(directory, 'disc.db');
  const first = await Database.open(path);
  let second: Database | undefined;
  try {
    for (const username of ['target', 'sender-one', 'sender-two'])
      await first.run('INSERT INTO users (username,password) VALUES (?,?)', [
        username,
        'unused-in-store-test',
      ]);
    second = await Database.open(path);
    const now = () => Date.parse('2026-10-27T23:59:59Z');
    const a = new SettingsService(new DatabaseSettingsStore(first), now);
    const b = new SettingsService(new DatabaseSettingsStore(second), now);
    const saves = await Promise.allSettled([
      a.update(1, { version: 0, privacy: { incomingDailyLimit: 1 } }),
      b.update(1, { version: 0, privacy: { incomingDailyLimit: 1 } }),
    ]);
    assert.equal(saves.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(
      saves.filter((result) => result.status === 'rejected' && result.reason.code === 'SETTINGS_CONFLICT')
        .length,
      1,
    );
    const invites = await Promise.allSettled([
      new InvitationService(new DatabaseInvitationStore(first), a, now).create(2, 1),
      new InvitationService(new DatabaseInvitationStore(second), b, now).create(3, 1),
    ]);
    assert.equal(invites.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(
      invites.filter((result) => result.status === 'rejected' && result.reason.code === 'INVITATION_LIMIT')
        .length,
      1,
    );
    assert.equal((await a.usage(1)).receivedToday, 1);
  } finally {
    await second?.close();
    await first.close();
    await rm(directory, { recursive: true });
  }
});
