import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { createApplication as application, type ApplicationOptions } from '../src/app.js';

/** Each fixture owns a random schema in an explicitly supplied test database. SQLite stays the default. */
export async function createApplication(options: ApplicationOptions) {
  if (!process.env.TEST_DATABASE_URL || options.dbPath !== ':memory:') return application(options);
  const schema = `qa_xid_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set('options', `-csearch_path=${schema}`);
  let cleaned = false;
  async function cleanup() {
    if (cleaned) return;
    cleaned = true;
    try {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  }
  try {
    const service = await application({ ...options, dbPath: url.toString() });
    const close = service.close;
    service.close = async () => {
      await close();
      await cleanup();
    };
    return service;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
