import type { SavedReceipt } from './types';
import { isNormalizedMoney } from './validation';

export const CSV_HEADER = 'Date,Merchant,Subtotal,Tax,Total,Currency';
export const CSV_MIME_TYPE = 'text/csv';
export const CSV_UTI = 'public.comma-separated-values-text';

function quoteCsv(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Text that a spreadsheet could read as a formula is prefixed with an apostrophe. */
function textCell(value: string | null): string {
  if (value == null) return '';
  const risky = /^[\s﻿]*[=+\-@＝＋－＠]/u.test(value) || /^[\t\r\n]/.test(value);
  return quoteCsv(risky ? `'${value}` : value);
}

/** Validated amounts (including negatives) pass through; anything else is treated as text. */
function moneyCell(value: string | null): string {
  if (value == null) return '';
  return isNormalizedMoney(value) ? value : textCell(value);
}

/** Receipt date ascending (unknown dates last), then created timestamp, then ID. */
export function sortForExport(rows: readonly SavedReceipt[]): SavedReceipt[] {
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...rows].sort((a, b) => {
    if (a.date !== b.date) {
      if (a.date == null) return 1;
      if (b.date == null) return -1;
      return cmp(a.date, b.date);
    }
    return cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id);
  });
}

/** Pure serializer: UTF-8 BOM, CRLF line endings, exact header, export order applied. */
export function serializeReceipts(rows: readonly SavedReceipt[]): string {
  const lines = sortForExport(rows).map((r) =>
    [
      r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : textCell(r.date),
      textCell(r.merchant),
      moneyCell(r.subtotal),
      moneyCell(r.tax),
      moneyCell(r.total),
      textCell(r.currency),
    ].join(','),
  );
  return '﻿' + [CSV_HEADER, ...lines].join('\r\n') + '\r\n';
}

/** e.g. receipts-2026-12-10.csv, using the device's local date. */
export function exportFileName(at: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `receipts-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}.csv`;
}
