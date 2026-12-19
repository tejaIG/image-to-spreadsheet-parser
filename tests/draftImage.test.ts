import { draftImageUri } from '@/features/receipts/image';

jest.mock('expo-image-manipulator', () => ({}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache/%2540anonymous%252Freceiptsheet' },
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
  },
}));

describe('draft photo lookup', () => {
  it('preserves the native cache directory escaping when opening a review', () => {
    const id = '86721e9d-6f32-4e8b-8537-512e00343bb0';
    expect(draftImageUri(id)).toBe(`file:///cache/%2540anonymous%252Freceiptsheet/receipt-drafts/${id}.jpg`);
  });

  it.each(['', '../other', 'file:///another.jpg', '%2Fcache'])('rejects invalid draft IDs (%s)', (id) => {
    expect(draftImageUri(id)).toBeNull();
  });
});
