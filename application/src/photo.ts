// Turns picked photos into small JPEGs that fit inside one Firestore document.
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  MAX_INLINE_PHOTO_CHARS,
  perPhotoCharBudget,
  remainingPhotoSlots,
  totalPhotoChars,
} from './domain/photos.ts';

export type DraftPhoto = {
  id: string;
  base64: string;
  uri?: string;
};

export type PickPhotosResult =
  | { status: 'denied'; source: 'camera' | 'library' }
  | { status: 'cancelled' }
  | { status: 'limit-reached' }
  | { status: 'ok'; photos: DraftPhoto[]; addedCount: number; failedCount: number; trimmedCount: number };

const QUALITY_LADDER = [
  [900, 0.6],
  [760, 0.52],
  [640, 0.46],
  [520, 0.4],
  [420, 0.35],
  [320, 0.28],
] as const;

async function shrinkPhoto(uri: string, maxChars: number): Promise<string | null> {
  for (const [width, compress] of QUALITY_LADDER) {
    const ref = await ImageManipulator.manipulate(uri).resize({ width }).renderAsync();
    const out = await ref.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    if (out.base64 && out.base64.length <= maxChars) return out.base64;
  }
  return null;
}

/** Opens the camera or photo library, supporting multi-select and repeated camera additions within the photo budget. */
export async function pickCheckInPhotos(
  source: 'camera' | 'library',
  existing: readonly DraftPhoto[],
): Promise<PickPhotosResult> {
  const remaining = remainingPhotoSlots(existing.length);
  if (remaining === 0) return { status: 'limit-reached' };

  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { status: 'denied', source: 'camera' };
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return { status: 'denied', source: 'library' };
  }

  const result = source === 'camera'
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
    : await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsMultipleSelection: remaining > 1,
        selectionLimit: remaining,
      });

  if (result.canceled || !result.assets || result.assets.length === 0) return { status: 'cancelled' };

  const assets = result.assets.slice(0, remaining);
  const trimmedCount = Math.max(0, result.assets.length - remaining);
  const working: DraftPhoto[] = existing.map((p) => ({ ...p }));

  const fixedChars = totalPhotoChars(working.filter((p) => !p.uri).map((p) => p.base64));
  const flexCount = working.filter((p) => Boolean(p.uri)).length + assets.length;
  const targetPerFlex = perPhotoCharBudget(flexCount, Math.max(0, MAX_INLINE_PHOTO_CHARS - fixedChars));

  if (totalPhotoChars(working.map((p) => p.base64)) + assets.length * targetPerFlex > MAX_INLINE_PHOTO_CHARS) {
    for (const item of working) {
      if (!item.uri || item.base64.length <= targetPerFlex) continue;
      try {
        const smaller = await shrinkPhoto(item.uri, targetPerFlex);
        if (smaller) item.base64 = smaller;
      } catch {
        // Keep the existing encoded photo if re-compression fails.
      }
    }
  }

  let addedCount = 0;
  let failedCount = 0;

  for (const [index, asset] of assets.entries()) {
    try {
      const usedChars = totalPhotoChars(working.map((p) => p.base64));
      const remainingAssets = assets.length - index;
      const budget = Math.floor((MAX_INLINE_PHOTO_CHARS - usedChars) / remainingAssets);
      if (budget < 12_000) {
        failedCount += 1;
        continue;
      }
      const base64 = await shrinkPhoto(asset.uri, budget);
      if (!base64 || usedChars + base64.length > MAX_INLINE_PHOTO_CHARS) {
        failedCount += 1;
        continue;
      }
      working.push({
        id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
        base64,
        uri: asset.uri,
      });
      addedCount += 1;
    } catch {
      failedCount += 1;
    }
  }

  return { status: 'ok', photos: working, addedCount, failedCount, trimmedCount };
}
