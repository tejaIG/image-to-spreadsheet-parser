import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { getReceiptRepository } from '@/db/database';
import type { SavedReceipt } from './types';

type State = { receipts: SavedReceipt[]; loading: boolean; error: boolean };

/** Saved receipts, newest saved first; reloads whenever the screen gains focus. */
export function useReceipts(limit?: number) {
  const [state, setState] = useState<State>({ receipts: [], loading: true, error: false });

  const refresh = useCallback(async () => {
    try {
      const all = await (await getReceiptRepository()).list();
      setState({ receipts: limit ? all.slice(0, limit) : all, loading: false, error: false });
    } catch {
      setState((s) => ({ ...s, loading: false, error: true }));
    }
  }, [limit]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return { ...state, refresh };
}
