// Server-side receipt field normalization & validation.
// Mirrors src/features/receipts/validation.ts so both Gemini and OpenAI outputs
// adhere to the exact same 6-field contract before reaching the client.

export type ReceiptFields = {
  merchant: string | null;
  date: string | null;
  subtotal: string | null;
  tax: string | null;
  total: string | null;
  currency: string | null;
};

const CURRENCY_CODES: ReadonlySet<string> = new Set(
  (
    'AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN ' +
    'BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB ' +
    'EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ' +
    'ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD ' +
    'MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR ' +
    'PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE ' +
    'SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU ' +
    'UZS VED VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG'
  ).split(' '),
);

const MERCHANT_MAX_LENGTH = 200;
const MAX_INTEGER_DIGITS = 12;
const MAX_FRACTION_DIGITS = 3;

function toNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function normalizeMerchant(value: unknown): string | null {
  const raw = toNullableString(value);
  if (raw === null) return null;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ').trim();
  if (cleaned === '') return null;
  return Array.from(cleaned).slice(0, MERCHANT_MAX_LENGTH).join('');
}

function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

function normalizeDate(value: unknown): string | null {
  const raw = toNullableString(value);
  if (raw === null) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1900 || !isRealDate(y, m, d)) return null;
  return raw;
}

function normalizeMoney(value: unknown): string | null {
  const raw = toNullableString(value);
  if (raw === null) return null;
  let text = raw.replace(/\s+/g, '').replace(/[−‒–]/g, '-');

  if (text.includes(',')) {
    if (/^[+-]?\d*,\d{1,2}$/.test(text)) {
      text = text.replace(',', '.');
    } else {
      return null;
    }
  }

  const match = /^([+-])?(\d+)?(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const [, sign, intPart = '', fracPart = ''] = match;
  if (intPart === '' && fracPart === '') return null;
  if (intPart.length > MAX_INTEGER_DIGITS || fracPart.length > MAX_FRACTION_DIGITS) {
    return null;
  }

  const strippedInt = intPart.replace(/^0+(?=\d)/, '') || '0';
  const isZero = /^0+$/.test(strippedInt) && (fracPart === '' || /^0+$/.test(fracPart));
  const prefix = sign === '-' && !isZero ? '-' : '';
  return fracPart ? `${prefix}${strippedInt}.${fracPart}` : `${prefix}${strippedInt}`;
}

function normalizeCurrency(value: unknown): string | null {
  const raw = toNullableString(value);
  if (raw === null) return null;
  const code = raw.toUpperCase();
  return CURRENCY_CODES.has(code) ? code : null;
}

/**
 * Coerces a raw AI extraction object into a clean 6-field ReceiptFields object.
 * Individually invalid values become null rather than failing the whole receipt.
 */
export function normalizeExtractedReceipt(raw: Record<string, unknown>): ReceiptFields {
  return {
    merchant: normalizeMerchant(raw.merchant),
    date: normalizeDate(raw.date),
    subtotal: normalizeMoney(raw.subtotal),
    tax: normalizeMoney(raw.tax),
    total: normalizeMoney(raw.total),
    currency: normalizeCurrency(raw.currency),
  };
}

export function hasAnyExtractedField(fields: ReceiptFields): boolean {
  return (
    fields.merchant !== null ||
    fields.date !== null ||
    fields.subtotal !== null ||
    fields.tax !== null ||
    fields.total !== null ||
    fields.currency !== null
  );
}
