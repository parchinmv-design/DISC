import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApplication } from './application-fixture.js';

test('built frontend serves assets and SPA routes while unknown API paths keep JSON 404', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-static-test-'));
  const html = '<!doctype html><html><body><div id="root">D.I.S.C.</div></body></html>';
  await writeFile(join(directory, 'index.html'), html);
  await writeFile(join(directory, 'asset.js'), 'window.disc = true;');
  const service = await createApplication({
    dbPath: ':memory:',
    jwtSecret: 'static-test-secret',
    staticDir: directory,
    production: true,
  });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  const address = service.server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    for (const path of ['/', '/observations/42', '/profile/7']) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get('cache-control'), 'no-cache');
      assert.ok(response.headers.get('content-security-policy')?.includes("script-src 'self'"));
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(await response.text(), html);
    }
    const asset = await fetch(base + '/asset.js');
    assert.equal(asset.status, 200);
    assert.equal(await asset.text(), 'window.disc = true;');
    const missingApi = await fetch(base + '/api/does-not-exist');
    assert.equal(missingApi.status, 404);
    assert.equal(typeof (await missingApi.json()).error, 'string');
    assert.equal(missingApi.headers.get('cache-control'), 'no-store');
    const health = await fetch(base + '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
  } finally {
    await service.close();
    await rm(directory, { recursive: true });
  }
});

test('configured static frontend fails clearly when its build is missing', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'disc-missing-build-test-'));
  try {
    await assert.rejects(
      createApplication({ dbPath: ':memory:', jwtSecret: 'static-test-secret', staticDir: directory }),
      /Не найдена сборка клиента/,
    );
  } finally {
    await rm(directory, { recursive: true });
  }
});
