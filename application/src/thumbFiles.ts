// Where small copies of photos are kept, in the app's cache folder, so rings and lists don't
// decode or download full photos again. Yours sit under your uid and day and go when that day's
// photos do. Copies of photos from the server carry the time their LIMITS.photoDays end in their
// name and are deleted after it. Signing out or deleting your account deletes them all.
import { Directory, File, Paths } from 'expo-file-system';
import type { DayKey } from './domain/dates.ts';
import { hashText } from './domain/hash.ts';

// Addresses are plain text here, worked out once: rings ask for theirs on every draw, and making
// a file object or looking on disk each time would slow a month of them down.
const ROOT = new Directory(Paths.cache, 'photo-thumbs').uri.replace(/\/$/, '');
const mine = (uid: string, day: DayKey) => `${ROOT}/mine/${uid}/${day}`;
const SHARED = `${ROOT}/shared`;

const hashes = new Map<string, string>();
function hashed(text: string): string {
  const before = hashes.get(text);
  if (before !== undefined) return before;
  const hash = hashText(text);
  hashes.set(text, hash);
  return hash;
}

/** Where the small copy of one of your photos goes, named for the original so a changed photo gets its own. */
export function myThumb(uid: string, day: DayKey, original: string, width: number): string {
  return `${mine(uid, day)}/${original.slice(original.lastIndexOf('/') + 1).replace(/\.jpg$/, '')}-${width}.jpg`;
}

/** Marks whose photo a shared copy is, and from which day, so yours can be found and deleted. */
const tag = (uid: string, day: DayKey) => hashed(`${uid}/${day}`);

/** Where the small copy of a photo on the server goes. It stops being shown at `expires`. */
export function sharedThumb(photo: { uid: string; day: DayKey; key: string; expires: number }, width: number): string {
  return `${SHARED}/${photo.expires}-${tag(photo.uid, photo.day)}-${hashed(photo.key)}-${width}.jpg`;
}

// What each address shows, once looked for: an image address, or null when it isn't made yet.
const known = new Map<string, string | null>();

/** The image for a small copy's address, or null until it's made. */
export function thumbAt(address: string): string | null {
  const before = known.get(address);
  if (before !== undefined) return before;
  const found = new File(address).exists ? address : null;
  known.set(address, found);
  return found;
}

/** Records what an address shows now: itself, or something standing in for it. */
export const setThumb = (address: string, image: string): void => void known.set(address, image);

function remove(folder: Directory) {
  try {
    if (folder.exists) folder.delete();
  } catch {
    // The cache folder is the system's to clear too; what's left goes at the next cleanup.
  }
  known.clear();
}

function removeShared(gone: (name: string) => boolean) {
  try {
    const folder = new Directory(SHARED);
    if (!folder.exists) return;
    for (const file of folder.list()) {
      if (file instanceof File && gone(file.name)) {
        file.delete();
      }
    }
    known.clear();
  } catch {
    // Tried again the next time the app opens.
  }
}

/** Deletes the small copies of your photos for a day, wherever they were made from. */
export function forgetMyThumbs(uid: string, day: DayKey): void {
  remove(new Directory(mine(uid, day)));
  const yours = `-${tag(uid, day)}-`;
  removeShared((name) => name.includes(yours));
}

/** Deletes every small copy. */
export const clearThumbs = (): void => remove(new Directory(ROOT));

/** Deletes the copies whose days are over. */
export const purgeThumbs = (now = Date.now()): void => removeShared((name) => !(Number.parseInt(name, 10) > now));
