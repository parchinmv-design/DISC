import { resolve } from 'node:path';
import { Database } from './db.js';
import { loadEnvironment } from './config.js';

loadEnvironment();

// Local bootstrap only: there is deliberately no public API for granting curator rights.
const [action, ...args] = process.argv.slice(2);
const email = args
  .find((value) => value.startsWith('--email='))
  ?.slice(8)
  .trim()
  .toLowerCase();
const userId = Number(args.find((value) => value.startsWith('--user-id='))?.slice(10));
if (
  !['list', 'grant', 'revoke'].includes(action ?? '') ||
  (action !== 'list' && !email && !(Number.isSafeInteger(userId) && userId > 0))
) {
  console.error(
    'Использование: npm run chronicles:manage -- list | grant --email=address | revoke --user-id=ID',
  );
  process.exitCode = 1;
} else {
  const db = await Database.open(process.env.DATABASE_URL || resolve(process.env.DB_PATH || 'disc.db'));
  try {
    if (action === 'list') {
      console.table(
        await db.all(`SELECT u.id,u.username,CASE WHEN c.user_id IS NULL THEN 'нет' ELSE 'да' END AS curator
        FROM users u LEFT JOIN chronicle_curators c ON c.user_id=u.id
        WHERE NOT EXISTS(SELECT 1 FROM chronicle_program p WHERE p.publisher_id=u.id) ORDER BY u.id`),
      );
    } else {
      const user = await db.get<{ id: number; username: string }>(
        `SELECT id,username FROM users WHERE ${email ? 'email' : 'id'}=?
        AND NOT EXISTS(SELECT 1 FROM chronicle_program p WHERE p.publisher_id=users.id)`,
        [email || userId],
      );
      if (!user) throw new Error('Аккаунт не найден. Проверьте адрес или ID через команду list.');
      if (action === 'grant')
        await db.run('INSERT INTO chronicle_curators(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING', [
          user.id,
        ]);
      else await db.run('DELETE FROM chronicle_curators WHERE user_id=?', [user.id]);
      console.log(
        `${user.username} (ID ${user.id}): права куратора ${action === 'grant' ? 'выданы' : 'отозваны'}.`,
      );
    }
  } finally {
    await db.close();
  }
}
