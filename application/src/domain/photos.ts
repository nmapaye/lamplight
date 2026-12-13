// Pure helpers for bounded multi-photo check-ins.

export const MAX_CHECKIN_PHOTOS = 4;
export const MAX_INLINE_PHOTO_CHARS = 400_000;

/** Returns true when a stored check-in document has non-empty extraPhotos. */
export function hasStoredExtraPhotos(data: { extraPhotos?: unknown } | undefined): boolean {
  return Array.isArray(data?.extraPhotos) && data.extraPhotos.length > 0;
}

/** Normalizes a Firestore check-in's primary and extra photos into an ordered list. */
export function normalizeCheckInPhotos(data: { photo?: unknown; extraPhotos?: unknown }): string[] {
  const primary = typeof data.photo === 'string' && data.photo.length > 0 ? data.photo : null;
  if (!primary) return [];
  const extras = Array.isArray(data.extraPhotos)
    ? data.extraPhotos.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : [];
  return [primary, ...extras].slice(0, MAX_CHECKIN_PHOTOS);
}

/** Splits an ordered photo list into the primary photo and up to three extra photos. */
export function splitCheckInPhotos(photos: readonly string[]): { photo: string | null; extraPhotos: string[] } {
  const clean = photos.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, MAX_CHECKIN_PHOTOS);
  return {
    photo: clean[0] ?? null,
    extraPhotos: clean.slice(1),
  };
}

/** Total base64 character length across all inline photos. */
export function totalPhotoChars(photos: readonly string[]): number {
  return photos.reduce((sum, item) => sum + item.length, 0);
}

/** Remaining slots before reaching the check-in photo cap. */
export function remainingPhotoSlots(currentCount: number, max = MAX_CHECKIN_PHOTOS): number {
  return Math.max(0, max - Math.max(0, currentCount));
}

/** Per-photo character budget when sharing the inline document cap. */
export function perPhotoCharBudget(photoCount: number, totalBudget = MAX_INLINE_PHOTO_CHARS): number {
  return Math.max(0, Math.floor(totalBudget / Math.max(1, photoCount)));
}

/** Returns concise user feedback when any picked photos failed or were trimmed at the limit. */
export function summarizePhotoPick(result: {
  addedCount: number;
  failedCount: number;
  trimmedCount: number;
  maxPhotos?: number;
}): string | null {
  const max = result.maxPhotos ?? MAX_CHECKIN_PHOTOS;
  if (result.failedCount === 0 && result.trimmedCount === 0) return null;
  if (result.addedCount === 0 && result.failedCount > 0) {
    return result.failedCount === 1 ? 'Couldn’t add that photo. Try another.' : 'Couldn’t add those photos. Try others.';
  }
  if (result.addedCount > 0 && result.failedCount > 0) {
    const base = `Added ${result.addedCount} ${result.addedCount === 1 ? 'photo' : 'photos'}. ${result.failedCount} couldn’t be added.`;
    return result.trimmedCount > 0 ? `${base} Limit is ${max}.` : base;
  }
  return `Kept up to ${max} photos.`;
}
