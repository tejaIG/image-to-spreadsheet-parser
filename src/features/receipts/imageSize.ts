// Pure image sizing rules (README §8.5). Kept native-free so it is unit-testable.

export const MAX_EDGE_PX = 2048;
export const JPEG_QUALITY = 0.85;
/** Fallback quality if the first JPEG is over the byte limit. */
export const JPEG_FALLBACK_QUALITY = 0.7;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // processed bytes, not base64

/**
 * Resize instruction that caps the longest edge, preserving aspect ratio.
 * Returns null when no resize is needed (never upscales) or the size is unknown.
 */
export function resizeTarget(
  width: number,
  height: number,
  maxEdge: number = MAX_EDGE_PX,
): { width: number } | { height: number } | null {
  if (!(width > 0) || !(height > 0)) return null;
  if (Math.max(width, height) <= maxEdge) return null;
  return width >= height ? { width: maxEdge } : { height: maxEdge };
}
