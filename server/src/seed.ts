import { resolve } from 'node:path';
import { Database } from './db.js';
import { seedDatabase } from './seed-data.js';
import { loadEnvironment } from './config.js';

loadEnvironment();
if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL) {
  throw new Error('Демонстрационные данные разрешены только в локальной SQLite-базе.');
}

const db = await Database.open(resolve(process.env.DB_PATH || 'disc.db'));
try {
  await seedDatabase(db);
  console.log('Добавлены 8 демо-наблюдений. У демонстрационных аккаунтов случайные недоступные пароли.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Не удалось добавить демо-данные.');
  process.exitCode = 1;
} finally {
  await db.close();
}
