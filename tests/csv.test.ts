import { exportFileName, serializeReceipts, sortForExport, CSV_HEADER } from '../src/features/receipts/csv';
import type { SavedReceipt } from '../src/features/receipts/types';

let n = 0;
function receipt(p: Partial<SavedReceipt>): SavedReceipt {
  n += 1;
  return {
    id: `id-${String(n).padStart(3, '0')}`,
    merchant: 'Shop',
    date: '2026-12-10',
    subtotal: null,
    tax: null,
    total: '1.00',
    currency: null,
    createdAt: `2026-12-10T10:00:${String(n).padStart(2, '0')}.000Z`,
    updatedAt: '2026-12-10T10:00:00.000Z',
    ...p,
  };
}
const lines = (csv: string) => csv.replace(/^﻿/, '').split('\r\n');

describe('CSV serializer', () => {
  it('writes BOM, exact header, CRLF and no blank trailing record', () => {
    const csv = serializeReceipts([
      receipt({ merchant: 'Walmart', date: '2026-12-09', subtotal: '42.40', tax: '2.80', total: '45.20', currency: 'USD' }),
      receipt({ merchant: 'Starbucks', subtotal: '10.00', tax: '0.80', total: '10.80', currency: 'USD' }),
    ]);
    expect(csv.startsWith('﻿Date,Merchant,Subtotal,Tax,Total,Currency\r\n')).toBe(true);
    expect(csv).toBe(
      '﻿' +
        `${CSV_HEADER}\r\n2026-12-09,Walmart,42.40,2.80,45.20,USD\r\n2026-12-10,Starbucks,10.00,0.80,10.80,USD\r\n`,
    );
    expect(csv.includes('\n\r\n')).toBe(false);
    expect(/[^\r]\n/.test(csv)).toBe(false);
  });

  it('writes only the header when there are no receipts', () => {
    expect(serializeReceipts([])).toBe(`﻿${CSV_HEADER}\r\n`);
  });

  it('serializes nulls as empty and keeps zero and negatives', () => {
    const csv = serializeReceipts([receipt({ date: null, subtotal: null, tax: '0.00', total: '-5.25', currency: null })]);
    expect(lines(csv)[1]).toBe(',Shop,,0.00,-5.25,');
    expect(csv).not.toMatch(/null|undefined|N\/A/);
  });

  it('quotes commas, quotes and newlines and keeps Unicode', () => {
    const csv = serializeReceipts([
      receipt({ merchant: 'Joe\'s "Diner", LLC' }),
      receipt({ merchant: 'Café Zürich 東京' }),
      receipt({ merchant: 'Line\nBreak' }),
    ]);
    const body = csv.replace(/^﻿/, '');
    expect(body).toContain('"Joe\'s ""Diner"", LLC"');
    expect(body).toContain(',Café Zürich 東京,');
    expect(body).toContain('"Line\nBreak"');
  });

  it('neutralizes formula injection in merchant text', () => {
    const risky = ['=HYPERLINK("x")', '+1+1', '-2+3', '@SUM(A1)', '  =1+1', '﻿=1', '＝1', '\tcmd'];
    const csv = serializeReceipts(risky.map((merchant) => receipt({ merchant })));
    const merchants = lines(csv).slice(1, -1);
    expect(merchants).toHaveLength(risky.length);
    for (const row of merchants) {
      const cell = row.split(',')[1];
      expect(cell.replace(/^"/, '').startsWith("'")).toBe(true);
    }
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('does not neutralize validated negative amounts but does neutralize bad ones', () => {
    const csv = serializeReceipts([receipt({ total: '-10.00', tax: '=1+2' as string })]);
    expect(lines(csv)[1]).toBe("2026-12-10,Shop,,'=1+2,-10.00,");
  });

  it('orders by date ascending, unknown dates last, then created, then id', () => {
    const a = receipt({ date: '2026-12-10', createdAt: '2026-12-10T09:00:00.000Z', id: 'b' });
    const b = receipt({ date: '2026-12-10', createdAt: '2026-12-10T09:00:00.000Z', id: 'a' });
    const c = receipt({ date: '2025-01-01', createdAt: '2026-12-11T00:00:00.000Z' });
    const d = receipt({ date: null, createdAt: '2020-01-01T00:00:00.000Z' });
    const e = receipt({ date: '2026-12-10', createdAt: '2026-12-10T08:00:00.000Z' });
    expect(sortForExport([d, a, e, b, c]).map((r) => r.id)).toEqual([c.id, e.id, 'a', 'b', d.id]);
    // Input is not mutated and output is stable regardless of input order.
    expect(sortForExport([c, b, a, e, d]).map((r) => r.id)).toEqual([c.id, e.id, 'a', 'b', d.id]);
  });

  it('names the file with the local export date', () => {
    expect(exportFileName(new Date(2026, 11, 10, 23, 59))).toBe('receipts-2026-12-10.csv');
    expect(exportFileName(new Date(2026, 0, 5))).toBe('receipts-2026-01-05.csv');
  });
});
