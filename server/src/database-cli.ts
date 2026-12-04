import { resolve } from 'node:path';
import { Database } from './db.js';
import { loadEnvironment } from './config.js';
import { transferSqlite } from './transfer.js';

loadEnvironment();
const [command, source, directory] = process.argv.slice(2);
if (!process.env.DATABASE_URL) throw new Error('Задайте DATABASE_URL PostgreSQL.');
const db = await Database.open(process.env.DATABASE_URL);
try {
  if (command === 'migrate') console.log('Миграции PostgreSQL применены.');
  else if (command === 'import' && source && directory) {
    const result = await transferSqlite(resolve(source), db, resolve(directory));
    console.log(JSON.stringify(result, null, 2));
  } else
    throw new Error('Использование: database-cli migrate | import <путь SQLite> <каталог резервных копий>');
} catch (error) {
  // PostgreSQL error objects may include private row values. Do not print them.
  console.error(
    error instanceof Error && !('code' in error)
      ? error.message
      : 'Операция отменена. Проверьте целостность, ограничения и доступ к базе.',
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
