import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { createReceiptRepository, type ReceiptRepository } from '@/features/receipts/repository';
import { runMigrations } from './migrations';

let ready: Promise<SQLiteDatabase> | null = null;

/** Opens the local database once and runs migrations before any repository use. */
export function getDatabase(): Promise<SQLiteDatabase> {
  if (!ready) {
    ready = (async () => {
      const db = await openDatabaseAsync('receiptsheet.db');
      await db.execAsync('PRAGMA secure_delete = ON;');
      await runMigrations(db);
      return db;
    })().catch((error: unknown) => {
      ready = null; // allow a retry after a failed open
      throw error;
    });
  }
  return ready;
}

export async function getReceiptRepository(): Promise<ReceiptRepository> {
  return createReceiptRepository(await getDatabase());
}
