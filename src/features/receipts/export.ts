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
export function cleanExports(all = false, strict = false): void {
  try {
    const dir = exportsDirectory();
    if (!dir.exists) return;
    const cutoff = Date.now() - EXPORT_RETENTION_MS;
    for (const entry of dir.list()) {
      if (entry instanceof File && (all || (entry.lastModified ?? 0) < cutoff)) entry.delete();
    }
  } catch (error) {
    if (strict) throw error;
    // Cleanup is best effort; anything left is retried on the next launch or export.
  }
}

export type ExportDestination = 'share' | 'folder';

/**
 * Exports every saved receipt. Sharing resolves when the share sheet closes.
 * Folder export resolves after the file is written to the chosen location.
 */
export async function exportReceiptsCsv(
  destination: ExportDestination = 'share',
): Promise<'shared' | 'saved' | 'empty' | 'canceled'> {
  const receipts = await (await getReceiptRepository()).list();
  if (receipts.length === 0) return 'empty';

  const csv = serializeReceipts(receipts);
  if (destination === 'folder') {
    let folder: Directory;
    try {
      folder = await Directory.pickDirectoryAsync();
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'ERR_PICKER_CANCELLED') return 'canceled';
      throw error;
    }

    const file = folder.createFile(exportFileName(), CSV_MIME_TYPE);
    try {
      await file.write(csv);
    } catch (error) {
      // Remove an incomplete copy if writing fails.
      try {
        file.delete();
      } catch {
        // Best-effort cleanup if access to the selected folder was lost.
      }
      throw error;
    }
    return 'saved';
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new ExportError("Sharing isn't available on this device.");
  }

  cleanExports();
  const dir = exportsDirectory();
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, exportFileName());
  file.create({ overwrite: true });
  await file.write(csv);

  await Sharing.shareAsync(file.uri, {
    mimeType: CSV_MIME_TYPE,
    UTI: CSV_UTI,
    dialogTitle: 'Export receipts',
  });
  return 'shared';
}
