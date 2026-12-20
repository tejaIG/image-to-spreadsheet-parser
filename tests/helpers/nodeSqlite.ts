import Database from 'better-sqlite3';
import type { SQLiteLike, SQLParam } from '../../src/db/sqlite';

/** Test-only adapter giving better-sqlite3 the expo-sqlite async API shape. */
export function openNodeDatabase(filename = ':memory:'): SQLiteLike & { close(): void } {
  const db = new Database(filename);
  return {
    async execAsync(source) {
      db.exec(source);
    },
    async runAsync(source, params: SQLParam[]) {
      const info = db.prepare(source).run(...params);
      return { changes: info.changes };
    },
    async getAllAsync<T>(source: string, params: SQLParam[]) {
      return db.prepare(source).all(...params) as T[];
    },
    async getFirstAsync<T>(source: string, params: SQLParam[]) {
      const stmt = db.prepare(source);
      const row = stmt.reader ? stmt.get(...params) : undefined;
      return (row ?? null) as T | null;
    },
    async withTransactionAsync(task) {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => db.close(),
  };
}
