// In-memory receipt image extraction & validation.
// Image bytes are never written to disk, storage buckets, or logs.

import { ParseApiError } from './errors.ts';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MiB (matches client src/features/receipts/image.ts)

export type SupportedMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export type ExtractedImage = {
  mimeType: SupportedMimeType;
  base64: string;
  bytes: number;
};

/**
 * Detects image format from magic bytes rather than trusting the client's
 * Content-Type header or file extension.
 */
export function detectImageMimeType(bytes: Uint8Array): SupportedMimeType | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/** Limit bytes during streaming even if Content-Length is absent or incorrect. */
async function readBoundedBody(request: Request, limit: number, timeoutMs: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!request.body) throw new ParseApiError('INVALID_IMAGE');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const read = async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      length += value.byteLength;
      if (length > limit) throw new ParseApiError('IMAGE_TOO_LARGE');
      chunks.push(value);
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ParseApiError('PARSE_TIMEOUT', 'Receipt upload timed out.')), timeoutMs);
  });
  try {
    await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timer);
    // A stalled sender must not delay an error response while cancellation settles.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/**
 * Reads the multipart `image` field into memory, validates size and magic bytes,
 * and returns a base64 payload ready for AI provider APIs.
 */
export async function extractReceiptImage(request: Request, uploadTimeoutMs = 20_000): Promise<ExtractedImage> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    throw new ParseApiError('INVALID_IMAGE', 'Expected multipart/form-data with an image field.');
  }

  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES + 64 * 1024) {
    throw new ParseApiError('IMAGE_TOO_LARGE');
  }

  const body = await readBoundedBody(request, MAX_IMAGE_BYTES + 64 * 1024, uploadTimeoutMs);
  let form: FormData;
  try {
    form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData();
  } catch {
    throw new ParseApiError('INVALID_IMAGE', 'Could not read multipart form data.');
  }

  const entry = form.get('image');
  if (!entry || typeof entry === 'string') {
    throw new ParseApiError('INVALID_IMAGE', 'Missing image file in form field "image".');
  }

  const buffer = await entry.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length === 0) {
    throw new ParseApiError('INVALID_IMAGE', 'Uploaded image is empty.');
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new ParseApiError('IMAGE_TOO_LARGE');
  }

  const mimeType = detectImageMimeType(bytes);
  if (!mimeType) {
    throw new ParseApiError('UNSUPPORTED_IMAGE', 'Only JPEG, PNG, and WebP images are supported.');
  }

  return {
    mimeType,
    base64: uint8ArrayToBase64(bytes),
    bytes: bytes.length,
  };
}
