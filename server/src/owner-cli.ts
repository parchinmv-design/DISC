import { resolve } from 'node:path';
import { Database } from './db.js';
import { loadEnvironment } from './config.js';
import { grantOwner } from './owner.js';
loadEnvironment();
const [id, name, created] = process.argv.slice(2);
if (!id || !name || !Number.isSafeInteger(Number(id)) || Number(id) < 1)
  throw new Error('Использование: owner-cli <ID> <точное имя> [дата создания ISO]');
const db = await Database.open(process.env.DATABASE_URL || resolve(process.env.DB_PATH || 'disc.db'));
try {
  const owner = await grantOwner(db, Number(id), name, created);
  console.log(`Владелец: ${owner.username} (ID ${owner.id}).`);
} finally {
  await db.close();
}
