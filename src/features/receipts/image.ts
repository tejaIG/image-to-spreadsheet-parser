// Pick, prepare and clean up the temporary receipt image (README §8.5).
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import {
  JPEG_FALLBACK_QUALITY,
  JPEG_QUALITY,
  MAX_IMAGE_BYTES,
  resizeTarget,
} from './imageSize';

export type ImageSource = 'camera' | 'library';

export type PickedImage = { uri: string; width: number; height: number };

export type PickOutcome =
  | { status: 'picked'; image: PickedImage }
  | { status: 'canceled' }
  | { status: 'denied'; canAskAgain: boolean };

export type PreparedImage = { uri: string; width: number; height: number; bytes: number };

export class ImagePrepError extends Error {
  constructor(public code: 'IMAGE_TOO_LARGE' | 'INVALID_IMAGE') {
    super(code);
  }
}

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false, // no forced cropping
  quality: 1, // we compress once, in prepareImage
  exif: false,
};

/** Opens the native camera or photo library. Permissions are requested only when needed. */
export async function pickImage(source: ImageSource): Promise<PickOutcome> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { status: 'denied', canAskAgain: permission.canAskAgain };
  }
  // The system photo picker does not need library permission on current iOS/Android.
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
      : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return { status: 'canceled' };
  return { status: 'picked', image: { uri: asset.uri, width: asset.width, height: asset.height } };
}

function draftsDirectory(): Directory {
  const dir = new Directory(Paths.cache, 'receipt-drafts');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function deleteQuietly(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Best effort: temporary cache files are also swept on startup.
  }
}

/** Removes a picker copy if it lives in our cache. Never touches the user's photo library. */
export function deletePickerCopy(uri: string) {
  if (uri.startsWith(Paths.cache.uri.replace(/\/+$/, '') + '/')) deleteQuietly(uri);
}

async function renderJpeg(uri: string, width: number, height: number, compress: number) {
  const context = ImageManipulator.manipulate(uri);
  try {
    const target = resizeTarget(width, height);
    if (target) context.resize(target);
    const ref = await context.renderAsync(); // applies EXIF orientation
    try {
      return await ref.saveAsync({ format: SaveFormat.JPEG, compress });
    } finally {
      ref.release();
    }
  } finally {
    context.release();
  }
}

/**
 * Orients, downsizes (longest edge 2048px, never upscaled) and re-encodes as JPEG,
 * then moves the result into an app-owned drafts folder named after the draft.
 */
export async function prepareImage(picked: PickedImage, draftId: string): Promise<PreparedImage> {
  let rendered;
  try {
    rendered = await renderJpeg(picked.uri, picked.width, picked.height, JPEG_QUALITY);
    if (new File(rendered.uri).size > MAX_IMAGE_BYTES) {
      deleteQuietly(rendered.uri);
      rendered = await renderJpeg(picked.uri, picked.width, picked.height, JPEG_FALLBACK_QUALITY);
    }
  } catch {
    if (rendered?.uri) deleteQuietly(rendered.uri);
    throw new ImagePrepError('INVALID_IMAGE');
  } finally {
    deletePickerCopy(picked.uri);
  }

  const file = new File(rendered.uri);
  try {
    const bytes = file.size;
    if (bytes > MAX_IMAGE_BYTES) throw new ImagePrepError('IMAGE_TOO_LARGE');
    if (!bytes || !Number.isFinite(rendered.width) || !Number.isFinite(rendered.height) ||
        rendered.width <= 0 || rendered.height <= 0) throw new ImagePrepError('INVALID_IMAGE');
    const destination = new File(draftsDirectory(), `${draftId}.jpg`);
    await file.move(destination);
    return { uri: file.uri, width: rendered.width, height: rendered.height, bytes };
  } catch (error) {
    deleteQuietly(file.uri);
    throw error;
  }
}

// Router parameters are decoded during navigation. Rebuild the URI from the ID
// so escaped directory names in the native cache path stay intact.
export function draftImageUri(id: string): string | null {
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return null;
  return new File(Paths.cache, 'receipt-drafts', id + '.jpg').uri;
}

/** Route parameters are untrusted. Only open an existing app-owned draft. */
export function readPreparedDraft(id: string, width: number, height: number): PreparedImage | null {
  const uri = draftImageUri(id);
  if (!uri || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  try {
    const file = new File(uri);
    const bytes = file.size;
    if (!file.exists || !bytes || bytes > MAX_IMAGE_BYTES) return null;
    return { uri, width, height, bytes };
  } catch {
    return null;
  }
}

/** Deletes a draft's temporary image (on save or discard). */
export function deleteDraftImage(uri: string | null | undefined) {
  deleteQuietly(uri);
}

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const MAX_SWEEP = 200;

/** Bounded startup cleanup of draft images left behind by a crash or force-quit. */
export function sweepStaleDraftImages(now = Date.now()) {
  try {
    const dir = new Directory(Paths.cache, 'receipt-drafts');
    if (!dir.exists) return;
    for (const entry of dir.list().slice(0, MAX_SWEEP)) {
      if (entry instanceof File && (entry.modificationTime ?? 0) < now - STALE_AFTER_MS) {
        deleteQuietly(entry.uri);
      }
    }
  } catch {
    // Non-fatal.
  }
}

/** Deletes every app-owned temporary receipt image (used by "Delete all local receipts"). */
export function cleanupAllTemporaryImages(strict = false) {
  try {
    const dir = new Directory(Paths.cache, 'receipt-drafts');
    if (dir.exists) dir.delete();
  } catch (error) {
    if (strict) throw error;
    // Non-fatal.
  }
}
