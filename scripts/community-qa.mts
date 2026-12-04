/** Isolated local browser fixture. Never opens or writes the user's application database. */
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createApplication } from '../server/src/app.js';
import { seedDatabase } from '../server/src/seed-data.js';
import sharp from 'sharp';

const root = 'A:/AI-Lab/artifacts/disc-community-2026-10-28';
await mkdir(root, { recursive: true });
const directory = await mkdtemp(join(root, 'browser-fixture-'));
const app = await createApplication({
  dbPath: join(directory, 'qa.db'),
  jwtSecret: randomBytes(32).toString('hex'),
  staticDir: resolve('client/dist'),
});
await seedDatabase(app.db);
app.server.listen(4310, '127.0.0.1');
await once(app.server, 'listening');
async function request(path: string, body: unknown, token?: string, method = 'POST') {
  const response = await fetch(`http://127.0.0.1:4310/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Error(`Fixture ${path}: ${response.status}`);
  return response.json();
}
const reader = await request('/auth/register', {
  username: 'Михаил',
  email: 'reader@example.test',
  password: 'LocalDemo2026!',
});
const writer = await request('/auth/register', {
  username: 'Алина',
  email: 'writer@example.test',
  password: 'LocalDemo2026!',
});
await request(
  '/me/profile',
  {
    philosophy: 'Стоицизм',
    bio: 'Замечаю маленькие детали. Люблю вопросы, на которые нельзя ответить сразу.',
    gender: null,
    interests: ['История идей', 'Кино', 'Наука'],
  },
  reader.token,
  'PATCH',
);
const object = await request(
  '/objects',
  {
    title: 'Может ли пауза быть частью разговора?',
    description:
      'Сегодня мы с другом долго шли молча. Раньше мне хотелось заполнить каждую паузу, а в этот раз молчание казалось продолжением мысли. Что делает разговор настоящим: слова или внимание между ними?',
    tags: ['Люди', 'Повседневность'],
    artifacts: [{ title: 'Пауза между словами', description: 'Несколько минут тишины на знакомой дороге' }],
  },
  reader.token,
);
const first = await request(
  `/objects/${object.id}/reflexions`,
  { content: 'Мне кажется, тишина — это тоже ответ. Иногда она говорит о доверии больше, чем слова.' },
  writer.token,
);
const second = await request(
  `/objects/${object.id}/reflexions`,
  {
    content:
      'А как отличить доверительную тишину от неловкой? Возможно, дело в том, хочется ли из неё поскорее выйти.',
    parent_id: first.id,
  },
  reader.token,
);
const third = await request(
  `/objects/${object.id}/reflexions`,
  {
    content:
      'Хороший вопрос. Наверное, в спокойной тишине ты остаёшься рядом с человеком, а не репетируешь следующую фразу.',
    parent_id: second.id,
  },
  writer.token,
);
await request(
  `/objects/${object.id}/reflexions`,
  {
    content:
      'Да, в такой тишине не нужно притворяться. Я заметил, что стал лучше слышать и собеседника, и себя.',
    parent_id: third.id,
  },
  reader.token,
);
await request(
  `/objects/${object.id}/reflexions`,
  { content: 'А иногда хочется просто помолчать рядом. И этого достаточно.', parent_id: first.id },
  writer.token,
);
await request(
  `/objects/${object.id}/reflexions`,
  { content: 'Для стоиков важна не сама пауза, а то, чем мы её наполняем внутри. Внимание — уже действие.' },
  reader.token,
);
await request(`/reflexions/${first.id}/react`, { type: 'aware' }, reader.token);
await request(`/reflexions/${second.id}/react`, { type: 'aware' }, writer.token);
await request(`/reflexions/${third.id}/react`, { type: 'chaotic' }, reader.token);
await request(`/objects/${object.id}/save`, { saved: true }, reader.token);
await request('/objects/1/save', { saved: true }, reader.token);
const invitation = await request('/dialog-requests', { targetUserId: writer.user.id }, reader.token);
await request(`/dialog-requests/${invitation.id}/accept`, {}, writer.token);
await request(
  '/messages',
  {
    toUserId: writer.user.id,
    content: 'Спасибо за мысль о тишине. Кажется, это тема для отдельного разговора.',
  },
  reader.token,
);
console.log(
  `Local QA: http://localhost:4310 · observation ${object.id} · reader@example.test / LocalDemo2026!`,
);
console.log(`Isolated data: ${directory}`);
const avatar = await sharp({ create: { width: 512, height: 512, channels: 4, background: '#769e84' } })
  .composite([
    {
      input: Buffer.from(
        '<svg width="512" height="512"><circle cx="256" cy="200" r="86" fill="#e8eddd"/><ellipse cx="256" cy="480" rx="180" ry="170" fill="#e8eddd"/></svg>',
      ),
    },
  ])
  .png()
  .toBuffer();
await writeFile(join(directory, 'demo-avatar.png'), avatar);
console.log(`Generated test avatar: ${join(directory, 'demo-avatar.png')}`);
process.on('SIGINT', () => void app.close().then(() => process.exit()));
