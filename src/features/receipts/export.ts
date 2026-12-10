import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { getReceiptRepository } from '@/db/database';
import { CSV_MIME_TYPE, CSV_UTI, exportFileName, serializeReceipts } from './csv';

/** App-owned exports are kept for one day so the share target can read them, then cleaned. */
const EXPORT_RETENTION_MS = 24 * 60 * 60 * 1000;

function exportsDirectory(): Directory {
  return new Directory(Paths.cache, 'exports');
}

export class ExportError extends Error {}

/** Deletes app-owned export files older than the retention period (or all of them). */
export function cleanExports(all = false): void {
  try {
    const dir = exportsDirectory();
    if (!dir.exists) return;
    const cutoff = Date.now() - EXPORT_RETENTION_MS;
    for (const entry of dir.list()) {
      if (entry instanceof File && (all || (entry.lastModified ?? 0) < cutoff)) entry.delete();
    }
  } catch {
    // Cleanup is best effort; anything left is retried on the next launch or export.
  }
}

/**
 * Writes every saved receipt to a CSV file and opens the native share sheet.
 * Resolves when the sheet closes; that does not prove the file was saved anywhere.
 */
export async function exportReceiptsCsv(): Promise<'shared' | 'empty'> {
  const receipts = await (await getReceiptRepository()).list();
  if (receipts.length === 0) return 'empty';
  if (!(await Sharing.isAvailableAsync())) {
    throw new ExportError("Sharing isn't available on this device.");
  }

  cleanExports();
  const dir = exportsDirectory();
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, exportFileName());
  file.create({ overwrite: true });
  await file.write(serializeReceipts(receipts));

  await Sharing.shareAsync(file.uri, {
    mimeType: CSV_MIME_TYPE,
    UTI: CSV_UTI,
    dialogTitle: 'Export receipts',
  });
  return 'shared';
}
