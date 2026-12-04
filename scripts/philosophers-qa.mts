/** Disposable local UI fixture. Never opens the user's database. */
import { mkdir, mkdtemp } from 'node:fs/promises';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { createApplication } from '../server/src/app.js';

const root = 'A:/AI-Lab/artifacts/disc-philosophers-2026-10-30';
await mkdir(root, { recursive: true });
const directory = await mkdtemp(join(root, 'browser-fixture-'));
const app = await createApplication({
  dbPath: join(directory, 'fixture.db'),
  jwtSecret: randomBytes(32).toString('hex'),
  staticDir: resolve('client/dist'),
});
app.server.listen(4314, '127.0.0.1');
await once(app.server, 'listening');
const response = await fetch('http://127.0.0.1:4314/api/auth/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'Читатель хроник',
    email: 'philosophers@example.test',
    password: 'LocalDemo2026!',
  }),
});
if (!response.ok) {
  await app.close();
  throw new Error(`Fixture account: ${response.status}`);
}
console.log('UI fixture: http://127.0.0.1:4314/philosophers');
console.log('Disposable account: philosophers@example.test / LocalDemo2026!');
console.log(`Fixture database: ${directory}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    void app.close().then(() => process.exit());
  });
