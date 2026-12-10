import { createRequestTracker, fromFormValues, toFormValues } from '@/features/receipts/draft';
import { EMPTY_FIELDS } from '@/features/receipts/types';

describe('form value mapping', () => {
  it('shows nulls as empty inputs without inventing defaults', () => {
    expect(toFormValues(EMPTY_FIELDS)).toEqual({ merchant: '', date: '', subtotal: '', tax: '', total: '', currency: '' });
  });
  it('keeps zero distinct from missing', () => {
    const fields = fromFormValues({ merchant: 'Shop', date: '', subtotal: '  ', tax: '0', total: '0.00', currency: '' });
    expect(fields).toEqual({ merchant: 'Shop', date: null, subtotal: null, tax: '0', total: '0.00', currency: null });
  });
});

describe('createRequestTracker', () => {
  it('ignores superseded responses', () => {
    const t = createRequestTracker();
    const first = t.start();
    const second = t.start();
    expect(t.isCurrent(first)).toBe(false);
    expect(t.isCurrent(second)).toBe(true);
  });
  it('ignores responses after cancel', () => {
    const t = createRequestTracker();
    const token = t.start();
    t.invalidate();
    expect(t.isCurrent(token)).toBe(false);
  });
});
