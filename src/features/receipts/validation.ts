import { CURRENCY_CODES } from './currencies';
import type { ReceiptFields } from './types';

export type FieldName = keyof ReceiptFields;
export type FieldErrors = Partial<Record<FieldName, string>>;

export type NormalizeResult = { fields: ReceiptFields; errors: FieldErrors };
export type SaveValidation = NormalizeResult & { ok: boolean };

export const MERCHANT_MAX_LENGTH = 200;
export const MAX_INTEGER_DIGITS = 12;
export const MAX_FRACTION_DIGITS = 3;

const MONEY_FIELDS = ['subtotal', 'tax', 'total'] as const;

type Outcome = { value: string | null; error?: string };

function blankToNull(input: string | null | undefined): string | null {
  if (input == null) return null;
  const trimmed = input.trim();
  return trimmed === '' ? null : trimmed;
}

export function normalizeMerchant(input: string | null | undefined): Outcome {
  if (input == null) return { value: null };
  // Line breaks and control characters become ordinary spaces.
  // eslint-disable-next-line no-control-regex
  const cleaned = input.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ').trim();
  if (cleaned === '') return { value: null };
  if (Array.from(cleaned).length > MERCHANT_MAX_LENGTH) {
    return { value: cleaned, error: `Use ${MERCHANT_MAX_LENGTH} characters or fewer.` };
  }
  return { value: cleaned };
}

export function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

export function normalizeDate(input: string | null | undefined): Outcome {
  const text = blankToNull(input);
  if (text == null) return { value: null };
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return { value: text, error: 'Use the format YYYY-MM-DD.' };
  const [, y, m, d] = match;
  if (!isRealDate(Number(y), Number(m), Number(d)) || Number(y) < 1900) {
    return { value: text, error: 'Enter a real calendar date.' };
  }
  return { value: text };
}

/**
 * Normalizes a money amount to a canonical ASCII decimal string.
 * Never rounds and never guesses grouping: "1,234" and "1.234,50" are rejected.
 */
export function normalizeMoney(input: string | null | undefined): Outcome {
  const raw = blankToNull(input);
  if (raw == null) return { value: null };
  let text = raw.replace(/\s+/g, '').replace(/[−‒–]/g, '-');

  if (text.includes(',')) {
    // A comma is accepted only as an explicit decimal separator (e.g. "12,50").
    if (/^[+-]?\d*,\d{1,2}$/.test(text)) {
      text = text.replace(',', '.');
    } else {
      return { value: raw, error: 'Use digits and a decimal point only, without thousands separators.' };
    }
  }

  const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[2] === '' && (match[3] ?? '') === '')) {
    return { value: raw, error: 'Enter an amount like 12.34.' };
  }
  const [, sign, intRaw, fracRaw = ''] = match;
  const intPart = intRaw.replace(/^0+(?=\d)/, '') || '0';
  if (intPart.length > MAX_INTEGER_DIGITS) {
    return { value: raw, error: 'That amount is too large.' };
  }
  if (fracRaw.length > MAX_FRACTION_DIGITS) {
    return { value: raw, error: `Use at most ${MAX_FRACTION_DIGITS} decimal places.` };
  }
  const isZero = /^0*$/.test(intPart + fracRaw);
  const negative = sign === '-' && !isZero;
  const body = fracRaw.length > 0 ? `${intPart}.${fracRaw}` : intPart;
  return { value: negative ? `-${body}` : body };
}

export function normalizeCurrency(input: string | null | undefined): Outcome {
  const text = blankToNull(input);
  if (text == null) return { value: null };
  const code = text.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code) || !CURRENCY_CODES.has(code)) {
    return { value: text, error: 'Use a 3-letter currency code such as USD or EUR.' };
  }
  return { value: code };
}

/** Normalizes all six fields. Invalid fields keep the user's text and get an error. */
export function normalizeFields(input: Partial<ReceiptFields>): NormalizeResult {
  const outcomes: Record<FieldName, Outcome> = {
    merchant: normalizeMerchant(input.merchant),
    date: normalizeDate(input.date),
    subtotal: normalizeMoney(input.subtotal),
    tax: normalizeMoney(input.tax),
    total: normalizeMoney(input.total),
    currency: normalizeCurrency(input.currency),
  };
  const fields = {} as ReceiptFields;
  const errors: FieldErrors = {};
  for (const key of Object.keys(outcomes) as FieldName[]) {
    fields[key] = outcomes[key].value;
    if (outcomes[key].error) errors[key] = outcomes[key].error;
  }
  return { fields, errors };
}

/** Full validation for saving: merchant and total are required. */
export function validateForSave(input: Partial<ReceiptFields>): SaveValidation {
  const { fields, errors } = normalizeFields(input);
  if (fields.merchant == null && !errors.merchant) errors.merchant = 'Merchant is required.';
  if (fields.total == null && !errors.total) errors.total = 'Total is required.';
  return { fields, errors, ok: Object.keys(errors).length === 0 };
}

/** Converts a normalized decimal string into a scaled integer (exact). */
function toScaled(value: string, scale: number): bigint {
  const negative = value.startsWith('-');
  const [intPart, frac = ''] = value.replace(/^-/, '').split('.');
  const digits = BigInt(intPart + frac.padEnd(scale, '0'));
  return negative ? -digits : digits;
}

/**
 * Advisory check: returns a warning when subtotal + tax differs from total.
 * Only compares when all three are present and valid. Never blocks saving.
 */
export function totalsWarning(fields: Pick<ReceiptFields, 'subtotal' | 'tax' | 'total'>): string | null {
  const values = MONEY_FIELDS.map((k) => normalizeMoney(fields[k]));
  if (values.some((v) => v.value == null || v.error)) return null;
  const [subtotal, tax, total] = values.map((v) => v.value as string);
  const scale = Math.max(...[subtotal, tax, total].map((v) => (v.split('.')[1] ?? '').length));
  if (toScaled(subtotal, scale) + toScaled(tax, scale) === toScaled(total, scale)) return null;
  return "Subtotal plus tax doesn't match the total. That can be fine for tips, discounts or fees.";
}

export function isNormalizedMoney(value: string): boolean {
  return /^-?(0|[1-9]\d{0,11})(\.\d{1,3})?$/.test(value);
}
