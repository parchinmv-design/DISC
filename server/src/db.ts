import sqlite3 from 'sqlite3';
import { AsyncLocalStorage } from 'node:async_hooks';
import { migrateDatabase } from './migrations.js';

export type Parameters = readonly (string | number | Buffer | null)[];
export abstract class Database {
  abstract readonly dialect: 'sqlite' | 'postgres';
  abstract transaction<T>(work: () => Promise<T>): Promise<T>;
  abstract run(sql: string, parameters?: Parameters): Promise<{ lastID: number; changes: number }>;
  abstract get<T>(sql: string, parameters?: Parameters): Promise<T | undefined>;
  abstract all<T>(sql: string, parameters?: Parameters): Promise<T[]>;
  abstract exec(sql: string): Promise<void>;
  abstract close(): Promise<void>;
  static async open(path: string): Promise<Database> {
    if (/^postgres(?:ql)?:\/\//.test(path)) {
      const { PostgresDatabase } = await import('./postgres.js');
      return PostgresDatabase.open(path);
    }
    return SqliteDatabase.open(path);
  }
  /** SQL expression comparing normalized timestamps, with explicit dialect handling. */
  timestamp(expression: string): string {
    return this.dialect === 'postgres' ? `CAST(${expression} AS timestamptz)` : `julianday(${expression})`;
  }
}
class SqliteDatabase extends Database {
  readonly dialect = 'sqlite' as const;
  private readonly scope = new AsyncLocalStorage<symbol>();
  private owner: symbol | undefined;
  private released: Promise<void> = Promise.resolve();
  private transactions: Promise<unknown> = Promise.resolve();
  private constructor(private readonly connection: sqlite3.Database) {
    super();
  }
  private async access<T>(work: () => Promise<T>): Promise<T> {
    while (this.owner && this.scope.getStore() !== this.owner) await this.released;
    return work();
  }
  /** Keep unrelated requests outside this connection's transaction, including reads. */
  transaction<T>(work: () => Promise<T>): Promise<T> {
    const run = async () => {
      let release!: () => void;
      this.released = new Promise<void>((resolve) => {
        release = resolve;
      });
      const token = Symbol('transaction');
      this.owner = token;
      try {
        return await this.scope.run(token, async () => {
          await this.exec('BEGIN IMMEDIATE');
          try {
            const result = await work();
            await this.exec('COMMIT');
            return result;
          } catch (error) {
            await this.exec('ROLLBACK');
            throw error;
          }
        });
      } finally {
        this.owner = undefined;
        release();
      }
    };
    const result = this.transactions.then(run, run);
    this.transactions = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  static async open(path: string): Promise<Database> {
    const db = await new Promise<Database>((resolve, reject) => {
      const connection = new sqlite3.Database(path, (error) =>
        error ? reject(error) : resolve(new SqliteDatabase(connection)),
      );
    });
    try {
      await db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
      await migrateDatabase(db, path, schema);
      return db;
    } catch (error) {
      await db.close();
      throw error;
    }
  }
  run(sql: string, parameters: Parameters = []): Promise<{ lastID: number; changes: number }> {
    return this.access(
      () =>
        new Promise((resolve, reject) =>
          this.connection.run(sql, [...parameters], function (error) {
            if (error) reject(error);
            else resolve({ lastID: this.lastID, changes: this.changes });
          }),
        ),
    );
  }
  get<T>(sql: string, parameters: Parameters = []): Promise<T | undefined> {
    return this.access(
      () =>
        new Promise((resolve, reject) =>
          this.connection.get(sql, [...parameters], (error, row: T) =>
            error ? reject(error) : resolve(row),
          ),
        ),
    );
  }
  all<T>(sql: string, parameters: Parameters = []): Promise<T[]> {
    return this.access(
      () =>
        new Promise((resolve, reject) =>
          this.connection.all(sql, [...parameters], (error, rows: T[]) =>
            error ? reject(error) : resolve(rows),
          ),
        ),
    );
  }
  exec(sql: string): Promise<void> {
    return this.access(
      () =>
        new Promise((resolve, reject) =>
          this.connection.exec(sql, (error) => (error ? reject(error) : resolve())),
        ),
    );
  }
  close(): Promise<void> {
    return new Promise((resolve, reject) =>
      this.connection.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
  role TEXT DEFAULT 'newcomer', created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS objects (
  id INTEGER PRIMARY KEY AUTOINCREMENT, author_id INTEGER NOT NULL, title TEXT NOT NULL,
  description TEXT, artifacts TEXT DEFAULT '[]', tags TEXT DEFAULT '[]', created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (author_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS reflexions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, object_id INTEGER NOT NULL, author_id INTEGER NOT NULL,
  content TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (object_id) REFERENCES objects(id), FOREIGN KEY (author_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS reactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, object_id INTEGER NOT NULL,
  type TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, object_id),
  FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (object_id) REFERENCES objects(id)
);
CREATE TABLE IF NOT EXISTS dialog_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_user_id INTEGER NOT NULL, to_user_id INTEGER NOT NULL,
  status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (from_user_id) REFERENCES users(id), FOREIGN KEY (to_user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_user_id INTEGER NOT NULL, to_user_id INTEGER NOT NULL,
  content TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (from_user_id) REFERENCES users(id), FOREIGN KEY (to_user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_objects_author ON objects(author_id);
CREATE INDEX IF NOT EXISTS idx_reflexions_object ON reflexions(object_id);
CREATE INDEX IF NOT EXISTS idx_reflexions_author ON reflexions(author_id);
CREATE INDEX IF NOT EXISTS idx_reactions_object ON reactions(object_id);
CREATE INDEX IF NOT EXISTS idx_reactions_user ON reactions(user_id);
CREATE INDEX IF NOT EXISTS idx_dialog_requests_from ON dialog_requests(from_user_id);
CREATE INDEX IF NOT EXISTS idx_dialog_requests_to ON dialog_requests(to_user_id);
CREATE INDEX IF NOT EXISTS idx_messages_from ON messages(from_user_id);
CREATE INDEX IF NOT EXISTS idx_messages_to ON messages(to_user_id);
`;
