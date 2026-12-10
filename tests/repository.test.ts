import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMigrations, SCHEMA_VERSION } from '../src/db/migrations';
import {
  createReceiptRepository,
  ReceiptNotFoundError,
  ReceiptValidationError,
} from '../src/features/receipts/repository';
import type { SavedReceipt } from '../src/features/receipts/types';
import { openNodeDatabase } from './helpers/nodeSqlite';

const base: SavedReceipt = {
  id: 'r1',
  merchant: 'Starbucks',
  date: '2026-12-10',
  subtotal: '10.00',
  tax: '0.80',
  total: '10.80',
  currency: 'USD',
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
};

async function setup(file = ':memory:') {
  const db = openNodeDatabase(file);
  await runMigrations(db);
  const repo = createReceiptRepository(db, () => new Date('2026-12-11T12:00:00.000Z'));
  return { db, repo };
}

describe('receipt repository', () => {
  it('creates and reads a receipt with decimal strings intact', async () => {
    const { repo } = await setup();
    await repo.create(base);
    expect(await repo.get('r1')).toEqual(base);
  });

  it('stores nulls as nulls and zero as zero', async () => {
    const { repo } = await setup();
    await repo.create({ ...base, date: null, subtotal: null, tax: '0.00', currency: null });
    expect(await repo.get('r1')).toMatchObject({ date: null, subtotal: null, tax: '0.00', currency: null });
  });

  it('normalizes and validates on create', async () => {
    const { repo } = await setup();
    await repo.create({ ...base, merchant: '  Shell ', total: '007.5', currency: 'usd' });
    expect(await repo.get('r1')).toMatchObject({ merchant: 'Shell', total: '7.5', currency: 'USD' });
    await expect(repo.create({ ...base, id: 'r2', merchant: ' ' })).rejects.toBeInstanceOf(ReceiptValidationError);
    await expect(repo.create({ ...base, id: 'r3', total: '1e3' })).rejects.toBeInstanceOf(ReceiptValidationError);
    expect(await repo.list()).toHaveLength(1);
  });

  it('lists newest saved first with id as tie-breaker', async () => {
    const { repo } = await setup();
    await repo.create({ ...base, id: 'a', createdAt: '2026-12-10T10:00:00.000Z' });
    await repo.create({ ...base, id: 'c', createdAt: '2026-12-09T10:00:00.000Z' });
    await repo.create({ ...base, id: 'b', createdAt: '2026-12-10T10:00:00.000Z' });
    expect((await repo.list()).map((r) => r.id)).toEqual(['b', 'a', 'c']);
  });

  it('does not duplicate a retried save of the same draft', async () => {
    const { repo } = await setup();
    await Promise.all([repo.create(base), repo.create(base)]);
    await repo.create(base);
    expect(await repo.list()).toHaveLength(1);
  });

  it('updates fields, preserves created_at and bumps updated_at', async () => {
    const { repo } = await setup();
    await repo.create(base);
    await repo.update('r1', { merchant: 'Starbucks Reserve', date: null, subtotal: null, tax: null, total: '-3.00', currency: 'EUR' });
    expect(await repo.get('r1')).toEqual({
      ...base,
      merchant: 'Starbucks Reserve',
      date: null,
      subtotal: null,
      tax: null,
      total: '-3.00',
      currency: 'EUR',
      updatedAt: '2026-12-11T12:00:00.000Z',
    });
  });

  it('rejects invalid updates and reports missing records', async () => {
    const { repo } = await setup();
    await repo.create(base);
    await expect(repo.update('r1', { ...base, total: null })).rejects.toBeInstanceOf(ReceiptValidationError);
    await expect(repo.update('nope', base)).rejects.toBeInstanceOf(ReceiptNotFoundError);
    expect(await repo.get('nope')).toBeNull();
  });

  it('deletes one and clears all', async () => {
    const { repo } = await setup();
    await repo.create(base);
    await repo.create({ ...base, id: 'r2' });
    await repo.remove('r1');
    await repo.remove('missing');
    expect((await repo.list()).map((r) => r.id)).toEqual(['r2']);
    await repo.removeAll();
    expect(await repo.list()).toEqual([]);
  });

  it('enforces required columns at the database level too', async () => {
    const { db } = await setup();
    await expect(
      db.runAsync("INSERT INTO receipts VALUES ('x', '  ', NULL, NULL, NULL, '1', NULL, 'a', 'a')", []),
    ).rejects.toThrow();
  });

  it('persists across restarts and reruns migrations without data loss', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'receipts-'));
    const file = join(dir, 'receipts.db');
    try {
      const first = await setup(file);
      await first.repo.create(base);
      first.db.close();

      const second = await setup(file);
      await runMigrations(second.db);
      expect(await second.repo.get('r1')).toEqual(base);
      const v = await second.db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
      expect(v?.user_version).toBe(SCHEMA_VERSION);
      second.db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses parameters, so hostile text is stored verbatim', async () => {
    const { repo } = await setup();
    const merchant = "Robert'); DROP TABLE receipts;--";
    await repo.create({ ...base, merchant });
    expect((await repo.get('r1'))?.merchant).toBe(merchant);
  });
});
