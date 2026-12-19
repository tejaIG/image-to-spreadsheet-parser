import { createRequestTracker, fromFormValues, hasFormChanges, toFormValues } from '@/features/receipts/draft';
import { EMPTY_FIELDS } from '@/features/receipts/types';

describe('form value mapping', () => {
  it('shows nulls as empty inputs without inventing defaults', () => {
    expect(toFormValues(EMPTY_FIELDS)).toEqual({ merchant: '', date: '', subtotal: '', tax: '', total: '', currency: '' });
  });
  it('protects actual edits and allows leaving after a change is reverted', () => {
    const original = toFormValues({ ...EMPTY_FIELDS, merchant: 'Cafe', total: '0.00' });
    const edited = { ...original, total: '0.01' };
    expect(hasFormChanges(edited, original)).toBe(true);
    expect(hasFormChanges({ ...edited, total: '0.00' }, original)).toBe(false);
    expect(hasFormChanges({ ...original, tax: '0' }, original)).toBe(true);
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
