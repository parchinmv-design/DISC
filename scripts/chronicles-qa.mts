/** Isolated browser fixtures. No user database, clock or account is modified. */
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createApplication } from '../server/src/app.js';
import { seedDatabase } from '../server/src/seed-data.js';
import { CHRONICLE_DAY, CHRONICLE_WEEK } from '../shared/chronicles.js';

const root = 'A:/AI-Lab/artifacts/disc-chronicles-2026-10-30';
await mkdir(root, { recursive: true });
const directory = await mkdtemp(join(root, 'browser-fixture-'));
const fixtures: Awaited<ReturnType<typeof createApplication>>[] = [];
for (const [index, stage] of ['voting', 'discussion', 'archived'].entries()) {
  let clock = Date.now();
  const app = await createApplication({
    dbPath: join(directory, `${stage}.db`),
    jwtSecret: randomBytes(32).toString('hex'),
    staticDir: resolve('client/dist'),
    now: () => clock,
  });
  fixtures.push(app);
  await seedDatabase(app.db);
  const port = 4311 + index;
  app.server.listen(port, '127.0.0.1');
  await once(app.server, 'listening');
  async function post(path: string, body: unknown, token?: string) {
    const response = await fetch(`http://127.0.0.1:${port}/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  }
  const reader = await post('/auth/register', {
    username: 'Михаил',
    email: 'reader@example.test',
    password: 'LocalDemo2026!',
  });
  const writer = await post('/auth/register', {
    username: 'Алина',
    email: 'writer@example.test',
    password: 'LocalDemo2026!',
  });
  await app.db.run('INSERT INTO chronicle_curators(user_id) VALUES(?)', [reader.user.id]);
  const first = await app.chronicles.current();
  await app.chronicles.vote(first.current.id, first.current.options[0]!.id, reader.user.id);
  await app.chronicles.vote(first.current.id, first.current.options[0]!.id, writer.user.id);
  if (index > 0) {
    clock += CHRONICLE_DAY;
    const current = await app.chronicles.current();
    const objectId = current.current.observationId!;
    const parent = await post(
      `/objects/${objectId}/reflexions`,
      {
        content: 'Иногда счастье — это десять минут без спешки. Главное, чтобы хватило внимания их заметить.',
      },
      reader.token,
    );
    const child = await post(
      `/objects/${objectId}/reflexions`,
      {
        content: 'Мне близка эта мысль. Получается, внимание можно тренировать так же, как привычку?',
        parent_id: parent.id,
      },
      writer.token,
    );
    await post(
      `/objects/${objectId}/reflexions`,
      {
        content:
          'Наверное, начать можно с одной детали в день. Без обязанности немедленно почувствовать себя счастливым.',
        parent_id: child.id,
      },
      reader.token,
    );
    await post(`/objects/${objectId}/react`, { type: 'aware' }, reader.token);
    await post(`/reflexions/${parent.id}/react`, { type: 'aware' }, writer.token);
    if (index === 2) {
      clock += 6 * CHRONICLE_DAY;
      await app.chronicles.current();
    }
    console.log(`${stage}: http://127.0.0.1:${port}/chronicles · observation ${objectId}`);
  } else console.log(`${stage}: http://127.0.0.1:${port}/`);
}
console.log('Local test account: reader@example.test / LocalDemo2026!');
console.log(`Isolated fixtures: ${directory}`);
async function stop() {
  await Promise.all(fixtures.map((app) => app.close()));
  process.exit();
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
