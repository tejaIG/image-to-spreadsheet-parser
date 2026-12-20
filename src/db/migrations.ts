import type { SQLiteLike } from './sqlite';

/** Ordered migrations; index + 1 is the schema version. Never edit a shipped entry. */
const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS receipts (
     id TEXT PRIMARY KEY NOT NULL,
     merchant TEXT NOT NULL CHECK (length(trim(merchant)) > 0),
     receipt_date TEXT,
     subtotal TEXT,
     tax TEXT,
     total TEXT NOT NULL CHECK (length(trim(total)) > 0),
     currency TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS idx_receipts_created_at
   ON receipts(created_at DESC, id DESC);`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Brings the schema up to date. Safe to run on every launch; never drops data. */
export async function runMigrations(db: SQLiteLike): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  for (let version = current + 1; version <= MIGRATIONS.length; version++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version - 1]);
      await db.execAsync(`PRAGMA user_version = ${version}`);
    });
  }
}
