const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-10" -> "Dec 10, 2026" with no timezone conversion. */
export function formatReceiptDate(date: string | null): string | null {
  if (!date) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const [, y, m, d] = match;
  return `${MONTHS[Number(m) - 1]} ${Number(d)}, ${y}`;
}

/** Amount with its currency code when known; never invents a symbol. */
export function formatAmount(amount: string, currency: string | null): string {
  return currency ? `${amount} ${currency}` : amount;
}
