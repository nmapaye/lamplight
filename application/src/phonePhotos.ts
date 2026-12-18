// Your own quiet-time photos, kept in the app's documents folder. Others see them for
// LIMITS.photoDays; you keep seeing them here after they leave the server. iPhone backups
// include the folder, it doesn't sync to your other devices, and deleting the app without a
// backup loses it. Each day is a folder of `{slot}-{time}.jpg` files, under your uid.
import { useEffect, useMemo, useState } from 'react';
import { Directory, File, Paths } from 'expo-file-system';
import type { DayKey } from './domain/dates.ts';
import { clearThumbs, forgetMyThumbs } from './thumbFiles.ts';

const PHOTO_FILE = /^[0-2]-\d+\.jpg$/;

function dayFolder(uid: string, day: DayKey): Directory {
  return new Directory(Paths.document, 'photos', uid, day);
}

/** A base64 JPEG as an image URI. */
export function dataUri(base64: string): string {
  return `data:image/jpeg;base64,${base64}`;
}

/** Your photos for a day on this phone, as file URIs in order, or none. */
export function phonePhotos(uid: string, day: DayKey): string[] {
  const folder = dayFolder(uid, day);
  if (!folder.exists) return [];
  return folder
    .list()
    .filter((f): f is File => f instanceof File && PHOTO_FILE.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((f) => f.uri);
}

let version = 0;
const listeners = new Set<() => void>();
function changed() {
  version += 1;
  listeners.forEach((l) => l());
}

/** Keeps `photos` (base64 JPEG, in order) as your photos for a day, in place of any before. */
export async function keepOnPhone(uid: string, day: DayKey, photos: readonly string[]): Promise<void> {
  const folder = dayFolder(uid, day);
  if (photos.length === 0) {
    removeFromPhone(uid, day);
    return;
  }
  folder.create({ intermediates: true, idempotent: true });
  const before = folder.list();
  // New names each time, so an image already on screen from the old file isn't shown again.
  const time = Date.now();
  for (const [slot, base64] of photos.entries()) {
    const file = new File(folder, `${slot}-${time}.jpg`);
    file.create({ overwrite: true });
    await file.write(base64, { encoding: 'base64' });
  }
  before.filter((f) => !f.name.endsWith(`-${time}.jpg`)).forEach((f) => f.delete());
  forgetMyThumbs(uid, day);
  changed();
}

/** Deletes your photos for a day from this phone. */
export function removeFromPhone(uid: string, day: DayKey) {
  const folder = dayFolder(uid, day);
  if (folder.exists) folder.delete();
  forgetMyThumbs(uid, day);
  changed();
}

/** Deletes all of someone's photos from this phone, with their account. */
export function removeAllFromPhone(uid: string) {
  const folder = new Directory(Paths.document, 'photos', uid);
  if (folder.exists) folder.delete();
  clearThumbs();
  changed();
}

/** Your photos for a day on this phone, kept current as they change; none when `wanted` is false. */
export function usePhonePhotos(uid: string, day: DayKey, wanted: boolean): string[] {
  const [seen, setSeen] = useState(version);
  useEffect(() => {
    const update = () => setSeen(version);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  // `seen` changes when the files do.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (wanted ? phonePhotos(uid, day) : []), [uid, day, wanted, seen]);
}

/** A photo's base64, from a data URI or a file on this phone. */
export async function base64Of(uri: string): Promise<string> {
  return uri.startsWith('data:') ? uri.slice(uri.indexOf(',') + 1) : new File(uri).base64();
}
