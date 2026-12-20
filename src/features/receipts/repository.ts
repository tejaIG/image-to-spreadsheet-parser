import type { SQLiteLike } from '../../db/sqlite';
import type { ReceiptFields, SavedReceipt } from './types';
import { validateForSave, type FieldErrors } from './validation';

export interface ReceiptRepository {
  list(): Promise<SavedReceipt[]>;
  get(id: string): Promise<SavedReceipt | null>;
  create(receipt: SavedReceipt): Promise<void>;
  update(id: string, fields: ReceiptFields): Promise<void>;
  remove(id: string): Promise<void>;
  removeAll(): Promise<void>;
}

export class ReceiptValidationError extends Error {
  constructor(public readonly errors: FieldErrors) {
    super('Receipt fields are invalid.');
    this.name = 'ReceiptValidationError';
  }
}

export class ReceiptNotFoundError extends Error {
  constructor(public readonly id: string) {
    super('Receipt not found.');
    this.name = 'ReceiptNotFoundError';
  }
}

type Row = {
  id: string;
  merchant: string;
  receipt_date: string | null;
  subtotal: string | null;
  tax: string | null;
  total: string;
  currency: string | null;
  created_at: string;
  updated_at: string;
};

const COLUMNS = 'id, merchant, receipt_date, subtotal, tax, total, currency, created_at, updated_at';

function fromRow(row: Row): SavedReceipt {
  return {
    id: row.id,
    merchant: row.merchant,
    date: row.receipt_date,
    subtotal: row.subtotal,
    tax: row.tax,
    total: row.total,
    currency: row.currency,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validated(fields: ReceiptFields) {
  const result = validateForSave(fields);
  if (!result.ok) throw new ReceiptValidationError(result.errors);
  return result.fields as ReceiptFields & { merchant: string; total: string };
}

export function createReceiptRepository(
  db: SQLiteLike,
  now: () => Date = () => new Date(),
): ReceiptRepository {
  return {
    async list() {
      const rows = await db.getAllAsync<Row>(
        `SELECT ${COLUMNS} FROM receipts ORDER BY created_at DESC, id DESC`,
        [],
      );
      return rows.map(fromRow);
    },

    async get(id) {
      const row = await db.getFirstAsync<Row>(`SELECT ${COLUMNS} FROM receipts WHERE id = ?`, [id]);
      return row ? fromRow(row) : null;
    },

    async create(receipt) {
      const f = validated(receipt);
      // A retried save of the same draft ID is a no-op, never a duplicate row.
      await db.runAsync(
        `INSERT INTO receipts (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [receipt.id, f.merchant, f.date, f.subtotal, f.tax, f.total, f.currency, receipt.createdAt, receipt.updatedAt],
      );
    },

    async update(id, fields) {
      const f = validated(fields);
      const { changes } = await db.runAsync(
        `UPDATE receipts SET merchant = ?, receipt_date = ?, subtotal = ?, tax = ?, total = ?,
           currency = ?, updated_at = ? WHERE id = ?`,
        [f.merchant, f.date, f.subtotal, f.tax, f.total, f.currency, now().toISOString(), id],
      );
      if (changes === 0) throw new ReceiptNotFoundError(id);
    },

    async remove(id) {
      await db.runAsync('DELETE FROM receipts WHERE id = ?', [id]);
    },

    async removeAll() {
      await db.runAsync('DELETE FROM receipts', []);
    },
  };
}
