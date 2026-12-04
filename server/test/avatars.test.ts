import assert from 'node:assert/strict';
import { removeAdminSchema } from './legacy-admin-schema.js';
import { test } from 'node:test';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { gzipSync } from 'node:zlib';
import { createApplication } from './application-fixture.js';

async function fixture(dbPath = ':memory:') {
  const service = await createApplication({
    allowUnverifiedRegistration: true,
    dbPath,
    jwtSecret: 'avatar-tests-local-secret',
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  const address = service.server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  async function request(path: string, method = 'GET', body?: unknown, token?: string) {
    return fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }
  async function register(username: string) {
    const response = await request('/api/auth/register', 'POST', {
      username,
      email: `${username}@example.test`,
      password: 'password123',
    });
    assert.equal(response.status, 201);
    return response.json() as Promise<{ user: { id: number }; token: string }>;
  }
  function upload(data: Buffer, token?: string, type = 'image/png') {
    return fetch(base + '/api/me/avatar', {
      method: 'PUT',
      body: data as unknown as BodyInit,
      headers: { 'Content-Type': type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  }
  return { ...service, base, request, register, upload };
}
const image = (color = '#df729a') =>
  sharp({ create: { width: 800, height: 600, channels: 3, background: color } })
    .png()
    .toBuffer();

test('avatar images are normalized, public in all author views, versioned, replaceable and removable', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('alice');
    const bob = await f.register('bob');
    const source = await sharp(await image())
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const saved = await f.upload(source, alice.token, 'image/jpeg');
    assert.equal(saved.status, 200);
    const account = await saved.json();
    const url = account.avatar_url as string;
    assert.match(url, new RegExp(`^/api/avatars/${alice.user.id}/[a-f0-9]{64}$`));
    assert.equal(account.avatar_data, undefined);
    assert.equal(account.avatar_version, undefined);
    const response = await f.request(url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    assert.equal(metadata.width, 512);
    assert.equal(metadata.height, 512);
    assert.equal(metadata.exif, undefined);
    assert.equal(metadata.orientation, undefined);
    const cached = await fetch(response.url, {
      headers: { 'If-None-Match': response.headers.get('etag')!, 'Cache-Control': 'max-age=0' },
    });
    assert.equal(cached.status, 304);
    const post = await (
      await f.request('/api/objects', 'POST', { title: 'Внимание к деталям' }, alice.token)
    ).json();
    assert.equal(post.author_avatar_url, url);
    const reply = await (
      await f.request(`/api/objects/${post.id}/reflexions`, 'POST', { content: 'Ответ автора' }, alice.token)
    ).json();
    assert.equal(reply.author_avatar_url, url);
    const invitation = await (
      await f.request('/api/dialog-requests', 'POST', { targetUserId: bob.user.id }, alice.token)
    ).json();
    const incoming = await (
      await f.request('/api/dialog-requests/incoming', 'GET', undefined, bob.token)
    ).json();
    assert.equal(incoming[0].from_avatar_url, url);
    assert.equal(incoming[0].from_avatar_version, undefined);
    await f.request(`/api/dialog-requests/${invitation.id}/accept`, 'POST', {}, bob.token);
    const people = await (await f.request(`/api/users/${bob.user.id}/interlocutors`)).json();
    assert.equal(people[0].avatar_url, url);
    await f.request(
      '/api/me/settings',
      'PATCH',
      { version: 0, privacy: { showPersonalInfo: false } },
      alice.token,
    );
    const profile = await (await f.request(`/api/users/${alice.user.id}/profile`)).json();
    assert.equal(profile.avatar_url, url);
    assert.equal(profile.email, undefined);
    assert.equal(
      (await (await f.request('/api/auth/me', 'GET', undefined, bob.token)).json()).avatar_url,
      null,
    );
    const replaced = await (await f.upload(await image('#5789d4'), alice.token)).json();
    assert.notEqual(replaced.avatar_url, url);
    assert.equal((await f.request(url)).status, 404);
    assert.equal((await f.request(replaced.avatar_url)).status, 200);
    const deleted = await f.request('/api/me/avatar', 'DELETE', undefined, alice.token);
    assert.equal(deleted.status, 200);
    assert.equal((await deleted.json()).avatar_url, null);
    assert.equal((await f.request(replaced.avatar_url)).status, 404);
    const detail = await (await f.request(`/api/objects/${post.id}`)).json();
    assert.equal(detail.author_avatar_url, null);
    assert.equal(detail.reflexions[0].author_avatar_url, null);
  } finally {
    await f.close();
  }
});

test('avatar upload requires authentication and rejects unsafe formats, corrupt, oversized and animated images', async () => {
  const f = await fixture();
  try {
    const alice = await f.register('validation');
    assert.equal((await f.upload(await image())).status, 401);
    assert.equal((await f.request('/api/me/avatar', 'DELETE')).status, 401);
    assert.equal((await f.upload(Buffer.from('<svg/>'), alice.token, 'image/svg+xml')).status, 415);
    assert.equal((await f.upload(Buffer.from('<svg/>'), alice.token)).status, 400);
    const compressed = await fetch(`${f.base}/api/me/avatar`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'image/png',
        'Content-Encoding': 'gzip',
      },
      body: gzipSync(await image()) as unknown as BodyInit,
    });
    assert.equal(compressed.status, 415);
    assert.equal((await f.upload(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), alice.token)).status, 400);
    assert.equal((await f.upload(Buffer.alloc(5 * 1024 * 1024 + 1), alice.token)).status, 413);
    const huge = await sharp({ create: { width: 5000, height: 4001, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();
    assert.equal((await f.upload(huge, alice.token)).status, 400);
    const animated = await sharp({ create: { width: 2, height: 4, channels: 3, background: '#fff' } })
      .raw()
      .toBuffer();
    animated.fill(0, 12);
    const webp = await sharp(animated, { raw: { width: 2, height: 4, channels: 3, pageHeight: 2 } })
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();
    assert.equal((await sharp(webp).metadata()).pages, 2);
    assert.equal((await f.upload(webp, alice.token, 'image/webp')).status, 400);
    assert.equal(
      (await (await f.request('/api/auth/me', 'GET', undefined, alice.token)).json()).avatar_url,
      null,
    );
  } finally {
    await f.close();
  }
});

test('version two is backed up once; avatar and existing content survive a server restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-avatar-v3-'));
  const path = join(directory, 'existing.db');
  let f: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    f = await fixture(path);
    const alice = await f.register('persistent');
    const post = await (
      await f.request('/api/objects', 'POST', { title: 'Сохранённое наблюдение' }, alice.token)
    ).json();
    // Recreate the exact previous schema on a disposable database only.
    await f.db.exec(removeAdminSchema);
    await f.db.exec(
      'DROP TABLE registration_challenges; ALTER TABLE users DROP COLUMN email_verified_at; ALTER TABLE users DROP COLUMN avatar_data; ALTER TABLE users DROP COLUMN avatar_version; PRAGMA user_version=2;',
    );
    await f.close();
    f = await fixture(path);
    assert.equal((await f.db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version, 8);
    assert.equal((await readdir(join(directory, 'backups'))).length, 1);
    assert.equal((await (await f.request(`/api/objects/${post.id}`)).json()).title, post.title);
    const saved = await (await f.upload(await image(), alice.token)).json();
    await f.close();
    f = await fixture(path);
    assert.equal((await readdir(join(directory, 'backups'))).length, 1);
    const login = await (
      await f.request('/api/auth/login', 'POST', {
        email: 'persistent@example.test',
        password: 'password123',
      })
    ).json();
    assert.equal(login.user.avatar_url, saved.avatar_url);
    assert.equal((await f.request(saved.avatar_url)).status, 200);
  } finally {
    await f?.close();
    await rm(directory, { recursive: true });
  }
});
