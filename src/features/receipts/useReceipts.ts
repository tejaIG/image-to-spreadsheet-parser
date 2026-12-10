// PLACEHOLDER until the SQLite milestone lands: same signature as the real hook,
// which replaces this file at merge.
import type { SavedReceipt } from './types';

export function useReceipts(_limit?: number) {
  return { receipts: [] as SavedReceipt[], loading: false, error: false, refresh: async () => {} };
}
