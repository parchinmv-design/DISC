import assert from 'node:assert/strict';
import test from 'node:test';

test('server exposes an isolated application factory instead of listening at import', async () => {
  const modulePath = '../src/app.ts';
  const api = await import(modulePath).catch(() => ({}));
  assert.equal(typeof api.createApplication, 'function', 'Missing isolated TypeScript server factory');
});
