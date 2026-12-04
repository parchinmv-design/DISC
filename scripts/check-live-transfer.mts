/** Verify a consistent copy of the local database against a disposable PostgreSQL schema. */
import { resolve } from 'node:path';
import { createApplication } from '../server/test/application-fixture.js';
import { transferSqlite } from '../server/src/transfer.js';
if (!process.env.TEST_DATABASE_URL) throw new Error('Set a dedicated TEST_DATABASE_URL.');
const source = process.argv[2];
const directory = process.argv[3];
if (!source || !directory)
  throw new Error('Usage: check-live-transfer.mts source.db private-backup-directory');
const service = await createApplication({ dbPath: ':memory:', jwtSecret: 'isolated-transfer-check-only' });
try {
  const result = await transferSqlite(resolve(source), service.db, resolve(directory));
  console.log(JSON.stringify({ verified: true, counts: result.counts }));
} finally {
  await service.close();
}
