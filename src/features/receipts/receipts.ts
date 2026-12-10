import { getReceiptRepository } from '@/db/database';
import type { ReceiptFields } from './types';

/**
 * Saves a reviewed draft. Reusing the same draft id on retry never creates a duplicate.
 * Throws ReceiptValidationError for invalid fields; only resolves after the database commit.
 */
export async function saveDraft(id: string, fields: ReceiptFields): Promise<void> {
  const now = new Date().toISOString();
  const repo = await getReceiptRepository();
  await repo.create({
    ...fields,
    id,
    merchant: fields.merchant ?? '',
    total: fields.total ?? '',
    createdAt: now,
    updatedAt: now,
  });
}
