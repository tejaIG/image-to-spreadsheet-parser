// Pure helpers for the unsaved-draft review flow (README §4.2–4.3).
import { FIELD_KEYS, type FieldKey, type ReceiptFields } from './types';

export type FormValues = Record<FieldKey, string>;

export function hasFormChanges(values: FormValues, initial: FormValues): boolean {
  return FIELD_KEYS.some((key) => values[key] !== initial[key]);
}

/** Parsed nulls become empty inputs (shown with a "Not found" placeholder), never defaults. */
export function toFormValues(fields: ReceiptFields): FormValues {
  const values = {} as FormValues;
  for (const key of FIELD_KEYS) values[key] = fields[key] ?? '';
  return values;
}

/** Empty inputs become null (unknown), so zero and missing stay distinct. */
export function fromFormValues(values: FormValues): ReceiptFields {
  const fields = {} as ReceiptFields;
  for (const key of FIELD_KEYS) fields[key] = values[key].trim() === '' ? null : values[key];
  return fields;
}

/**
 * Tracks the single active parse request of a draft. A response is applied only if
 * its token is still current, so canceled or superseded responses are ignored.
 */
export function createRequestTracker() {
  let current = 0;
  return {
    start: () => ++current,
    isCurrent: (token: number) => token === current,
    invalidate: () => {
      current += 1;
    },
  };
}
