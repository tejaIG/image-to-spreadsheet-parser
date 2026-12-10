// Shared client data contracts (README §7.1, verbatim).

export type ReceiptFields = {
  merchant: string | null;
  date: string | null;
  subtotal: string | null;
  tax: string | null;
  total: string | null;
  currency: string | null;
};

export type SavedReceipt = Omit<ReceiptFields, 'merchant' | 'total'> & {
  id: string;
  merchant: string;
  total: string;
  createdAt: string; // UTC ISO timestamp
  updatedAt: string; // UTC ISO timestamp
};

export type ParseResult = {
  requestId: string;
  receipt: ReceiptFields;
};

export const FIELD_KEYS = ['merchant', 'date', 'subtotal', 'tax', 'total', 'currency'] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export const EMPTY_FIELDS: ReceiptFields = {
  merchant: null,
  date: null,
  subtotal: null,
  tax: null,
  total: null,
  currency: null,
};
