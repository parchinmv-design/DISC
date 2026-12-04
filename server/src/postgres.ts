import pg, { type PoolClient } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Database, type Parameters } from './db.js';
import { migratePostgres } from './postgres-schema.js';

/** Bind markers only. SQL dialect differences stay explicit in stores, never rewritten here. */
export function postgresParameters(sql: string): string {
  let index = 0;
  return sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\?/g, (token) =>
    token === '?' ? `$${++index}` : token,
  );
}
const identityTables = new Set([
  'users',
  'objects',
  'reflexions',
  'reactions',
  'messages',
  'dialog_requests',
  'chronicle_rounds',
  'chronicle_options',
]);
export class PostgresDatabase extends Database {
  readonly dialect = 'postgres' as const;
  private readonly scope = new AsyncLocalStorage<PoolClient>();
  private constructor(private readonly pool: pg.Pool) {
    super();
  }
  static async open(url: string): Promise<PostgresDatabase> {
    const pool = new pg.Pool({
      connectionString: url,
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 15_000,
      application_name: 'xid',
      // Counts and millisecond deadlines are part of the numeric API contract. Do not mutate global parsers.
      types: {
        getTypeParser: (oid, format) =>
          oid === 20
            ? (value: string) => {
                const parsed = Number(value);
                if (!Number.isSafeInteger(parsed)) throw new Error('Database integer exceeds the API range.');
                return parsed;
              }
            : pg.types.getTypeParser(oid, format),
      },
    });
    pool.on('error', () => console.error('PostgreSQL: потеряно свободное соединение.'));
    const db = new PostgresDatabase(pool);
    try {
      await migratePostgres(db);
      return db;
    } catch (error) {
      await pool.end();
      throw error;
    }
  }
  private query(sql: string, parameters: Parameters = []) {
    return (this.scope.getStore() ?? this.pool).query(postgresParameters(sql), [...parameters]);
  }
  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.scope.getStore()) return work();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      try {
        // Shared across processes; ordinary reads use the pool independently.
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtext(current_database()),hashtext(current_schema()))',
        );
        const value = await this.scope.run(client, work);
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    } finally {
      client.release();
    }
  }
  async run(sql: string, parameters: Parameters = []) {
    const table = /^\s*INSERT\s+INTO\s+([a-z_]+)/i.exec(sql)?.[1]?.toLowerCase();
    const returning = table && identityTables.has(table) && !/\bRETURNING\b/i.test(sql);
    const result = await this.query(returning ? `${sql.replace(/;\s*$/, '')} RETURNING id` : sql, parameters);
    return { lastID: Number(result.rows[0]?.id ?? 0), changes: result.rowCount ?? 0 };
  }
  async get<T>(sql: string, parameters: Parameters = []): Promise<T | undefined> {
    return (await this.query(sql, parameters)).rows[0] as T | undefined;
  }
  async all<T>(sql: string, parameters: Parameters = []): Promise<T[]> {
    return (await this.query(sql, parameters)).rows as T[];
  }
  async exec(sql: string) {
    await this.query(sql);
  }
  async close() {
    await this.pool.end();
  }
}
