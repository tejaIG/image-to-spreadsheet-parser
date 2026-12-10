import { MAX_EDGE_PX, resizeTarget } from '@/features/receipts/imageSize';

describe('resizeTarget', () => {
  it('caps the longest edge at 2048px, keeping aspect ratio', () => {
    expect(resizeTarget(4032, 3024)).toEqual({ width: MAX_EDGE_PX });
    expect(resizeTarget(3024, 4032)).toEqual({ height: MAX_EDGE_PX });
    expect(resizeTarget(1000, 6000)).toEqual({ height: MAX_EDGE_PX }); // long narrow receipt
  });
  it('never upscales small images', () => {
    expect(resizeTarget(800, 600)).toBeNull();
    expect(resizeTarget(2048, 2048)).toBeNull();
  });
  it('skips resizing when dimensions are unknown', () => {
    expect(resizeTarget(0, 0)).toBeNull();
    expect(resizeTarget(NaN, 100)).toBeNull();
  });
});
