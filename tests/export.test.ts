import { Directory } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { getReceiptRepository } from '@/db/database';
import { exportReceiptsCsv } from '@/features/receipts/export';
import { serializeReceipts } from '@/features/receipts/csv';
import type { SavedReceipt } from '@/features/receipts/types';

jest.mock('expo-file-system', () => ({
  Directory: { pickDirectoryAsync: jest.fn() },
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn() }));
jest.mock('@/db/database', () => ({ getReceiptRepository: jest.fn() }));

const receipts: SavedReceipt[] = [
  {
    id: 'a',
    date: '2008-05-16',
    merchant: 'Harrods Limited',
    subtotal: null,
    tax: null,
    total: '3.75',
    currency: 'GBP',
    createdAt: '2026-12-19T00:00:00.000Z',
    updatedAt: '2026-12-19T00:00:00.000Z',
  },
];

describe('direct folder export', () => {
  const pickFolder = jest.mocked(Directory.pickDirectoryAsync);
  const write = jest.fn();
  const remove = jest.fn();
  const createFile = jest.fn(() => ({ write, delete: remove }));

  beforeEach(() => {
    jest.clearAllMocks();
    write.mockResolvedValue(undefined);
    pickFolder.mockResolvedValue({ createFile } as unknown as Directory);
    jest.mocked(getReceiptRepository).mockResolvedValue({
      list: async () => receipts,
    } as Awaited<ReturnType<typeof getReceiptRepository>>);
  });

  it('writes the normal CSV directly without requiring a share target', async () => {
    await expect(exportReceiptsCsv('folder')).resolves.toBe('saved');
    expect(createFile).toHaveBeenCalledWith(expect.stringMatching(/^receipts-.*\.csv$/), 'text/csv');
    expect(write).toHaveBeenCalledWith(serializeReceipts(receipts));
    expect(Sharing.isAvailableAsync).not.toHaveBeenCalled();
  });

  it('returns normally if the user cancels the folder picker', async () => {
    pickFolder.mockRejectedValueOnce(Object.assign(new Error('Canceled'), { code: 'ERR_PICKER_CANCELLED' }));
    await expect(exportReceiptsCsv('folder')).resolves.toBe('canceled');
    expect(createFile).not.toHaveBeenCalled();
  });

  it('removes an incomplete file and reports write failure', async () => {
    write.mockRejectedValueOnce(new Error('Storage full'));
    await expect(exportReceiptsCsv('folder')).rejects.toThrow('Storage full');
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
