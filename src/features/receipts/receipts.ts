// PLACEHOLDER until the SQLite milestone lands: same signature as the real saveDraft,
// which replaces this file at merge. Rejects so the UI never shows false success.
import type { ReceiptFields } from './types';

export async function saveDraft(_id: string, _fields: ReceiptFields): Promise<void> {
  throw new Error('Saving is not available in this build yet.');
}
