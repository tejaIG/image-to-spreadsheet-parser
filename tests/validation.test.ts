import {
  normalizeCurrency,
  normalizeDate,
  normalizeFields,
  normalizeMerchant,
  normalizeMoney,
  totalsWarning,
  validateForSave,
} from '../src/features/receipts/validation';
import { formatAmount, formatReceiptDate } from '../src/features/receipts/format';

const full = { merchant: 'Starbucks', date: '2026-12-10', subtotal: '10.00', tax: '0.80', total: '10.80', currency: 'USD' };

describe('merchant', () => {
  it('trims and requires a value to save', () => {
    expect(normalizeMerchant('  Shell  ').value).toBe('Shell');
    expect(validateForSave({ ...full, merchant: '   ' }).errors.merchant).toBe('Merchant is required.');
    expect(validateForSave({ ...full, merchant: null }).ok).toBe(false);
  });
  it('turns line breaks and control characters into spaces', () => {
    expect(normalizeMerchant('Joe\'s\r\nCafé\t"Bar", Inc').value).toBe('Joe\'s  Café "Bar", Inc');
  });
  it('keeps non-Latin names and enforces 200 characters', () => {
    expect(normalizeMerchant('東京カフェ').value).toBe('東京カフェ');
    expect(normalizeMerchant('a'.repeat(200)).error).toBeUndefined();
    expect(normalizeMerchant('a'.repeat(201)).error).toMatch(/200/);
  });
});

describe('money', () => {
  it('keeps null distinct from zero', () => {
    expect(normalizeMoney(null).value).toBeNull();
    expect(normalizeMoney('   ').value).toBeNull();
    expect(normalizeMoney('0').value).toBe('0');
    expect(normalizeMoney('0.00').value).toBe('0.00');
  });
  it('requires a total to save', () => {
    expect(validateForSave({ ...full, total: null }).errors.total).toBe('Total is required.');
    expect(validateForSave({ ...full, total: '0.00' }).ok).toBe(true);
  });
  it('accepts negative refunds and normalizes negative zero', () => {
    expect(normalizeMoney('-12.50').value).toBe('-12.50');
    expect(normalizeMoney('−3.20').value).toBe('-3.20');
    expect(normalizeMoney('-0.00').value).toBe('0.00');
    expect(normalizeMoney('+4').value).toBe('4');
  });
  it('normalizes leading zeros and whitespace, preserving precision', () => {
    expect(normalizeMoney('007.50').value).toBe('7.50');
    expect(normalizeMoney(' 1 234.5 ').value).toBe('1234.5');
    expect(normalizeMoney('.5').value).toBe('0.5');
    expect(normalizeMoney('12.345').value).toBe('12.345');
  });
  it('accepts an explicit decimal comma but never guesses grouping', () => {
    expect(normalizeMoney('12,50').value).toBe('12.50');
    expect(normalizeMoney('1,234').error).toBeDefined();
    expect(normalizeMoney('1.234,50').error).toBeDefined();
    expect(normalizeMoney('1,234.50').error).toBeDefined();
  });
  it('rejects symbols, exponents, NaN, infinity and junk', () => {
    for (const bad of ['$10', '1e3', 'NaN', 'Infinity', '10.0.0', '-', '.', 'abc', '--1']) {
      expect(normalizeMoney(bad).error).toBeDefined();
    }
  });
  it('rejects more than 3 decimals or 12 integer digits instead of rounding', () => {
    expect(normalizeMoney('1.2345').error).toMatch(/3 decimal/);
    expect(normalizeMoney('999999999999.999').value).toBe('999999999999.999');
    expect(normalizeMoney('1000000000000').error).toBeDefined();
    expect(normalizeMoney('000000000000001').value).toBe('1');
  });
});

describe('currency', () => {
  it('uppercases recognized codes', () => {
    expect(normalizeCurrency('eur').value).toBe('EUR');
    expect(normalizeCurrency(' usd ').value).toBe('USD');
  });
  it('rejects arbitrary strings and symbols', () => {
    for (const bad of ['$', 'US', 'DOLLAR', 'ABC', 'XXX', '€']) {
      expect(normalizeCurrency(bad).error).toBeDefined();
    }
  });
  it('allows blank', () => {
    expect(normalizeCurrency('').value).toBeNull();
  });
});

describe('dates', () => {
  it('accepts real ISO dates including leap days', () => {
    expect(normalizeDate('2024-02-29').error).toBeUndefined();
    expect(normalizeDate('2000-02-29').error).toBeUndefined();
  });
  it('rejects invalid leap days, months and days', () => {
    for (const bad of ['2026-02-29', '1900-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-01-00']) {
      expect(normalizeDate(bad).error).toBeDefined();
    }
  });
  it('rejects ambiguous or non-ISO formats', () => {
    for (const bad of ['03/04/2026', '2026-1-5', '10 Dec 2026', '2026-12-10T00:00:00Z']) {
      expect(normalizeDate(bad).error).toBeDefined();
    }
  });
  it('displays date-only values without timezone shifts', () => {
    expect(formatReceiptDate('2026-01-01')).toBe('Jan 1, 2026');
    expect(formatReceiptDate('2026-12-31')).toBe('Dec 31, 2026');
    expect(formatReceiptDate(null)).toBeNull();
  });
});

describe('totals consistency', () => {
  it('is exact, not floating point', () => {
    expect(totalsWarning({ subtotal: '0.1', tax: '0.2', total: '0.3' })).toBeNull();
    expect(totalsWarning({ subtotal: '10.00', tax: '0.80', total: '10.80' })).toBeNull();
  });
  it('handles mixed precision', () => {
    expect(totalsWarning({ subtotal: '10', tax: '0.8', total: '10.800' })).toBeNull();
    expect(totalsWarning({ subtotal: '-10.00', tax: '-0.80', total: '-10.8' })).toBeNull();
  });
  it('warns on a discrepancy without blocking save', () => {
    const tip = { ...full, total: '12.80' };
    expect(totalsWarning(tip)).toMatch(/doesn't match/);
    expect(validateForSave(tip).ok).toBe(true);
  });
  it('skips the check when a value is missing', () => {
    expect(totalsWarning({ subtotal: null, tax: '0.80', total: '10.80' })).toBeNull();
  });
});

describe('normalizeFields', () => {
  it('returns normalized fields and per-field errors', () => {
    const r = normalizeFields({ merchant: ' A ', date: '', subtotal: '1,5', tax: null, total: '2', currency: 'xyz' });
    expect(r.fields).toMatchObject({ merchant: 'A', date: null, subtotal: '1.5', tax: null, total: '2' });
    expect(Object.keys(r.errors)).toEqual(['currency']);
  });
  it('formats amounts without inventing symbols', () => {
    expect(formatAmount('10.80', 'USD')).toBe('10.80 USD');
    expect(formatAmount('10.80', null)).toBe('10.80');
  });
});
