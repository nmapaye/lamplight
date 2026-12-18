// Logging, editing and taking back your own quiet time: the check-in on the server, and its
// photos kept on your phone as well, since others see them for LIMITS.photoDays only.
import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { router, useNavigation } from 'expo-router';
import type { Firestore } from 'firebase/firestore';
import { getCheckInPhotos, photosShared, saveWithSharing, undoCheckIn, type Sharing } from './backend/checkins.ts';
import { AppError, type CheckIn, type Group } from './backend/types.ts';
import type { DayKey } from './domain/dates.ts';
import { namesSentence } from './domain/groups.ts';
import type { Passage } from './domain/passages.ts';
import type { Streak } from './domain/streaks.ts';
import { noteLogged } from './motion.ts';
import { base64Of, dataUri, keepOnPhone, phonePhotos, removeFromPhone } from './phonePhotos.ts';

/** Shown where photos are added. */
export const PHOTO_NOTICE =
  'Friends and groups see new photos for 7 days. Server copies can stay longer until cleanup runs. Photos saved on this iPhone stay here and in backups. They don’t sync to other devices. Deleting the app without a backup loses those copies.';

/** A photo on the Log screens: where it shows from, and its slot if the quiet time already has it. */
export type EditPhoto = { uri: string; slot?: number };

/** How many photos a quiet time has, in photo documents or, from older builds, inside it. */
export function photoTotal(c: CheckIn | null): number {
  return c ? c.photoCount || c.inlinePhotos.length : 0;
}

/**
 * Your quiet time's photos, to edit: from this phone, else from the server while others can
 * still see them, else those stored inside a check-in from an older build.
 */
export async function photosToEdit(db: Firestore, me: string, c: CheckIn | null): Promise<EditPhoto[]> {
  if (!c) return [];
  const onPhone = c.photoCount > 0 ? phonePhotos(me, c.day) : [];
  if (onPhone.length > 0 && (onPhone.length === c.photoCount || !photosShared(c))) {
    return onPhone.slice(0, c.photoCount).map((uri, slot) => ({ uri, slot }));
  }
  if (photosShared(c)) {
    const found = await getCheckInPhotos(db, c);
    return found.flatMap((base64, slot) => (base64 ? [{ uri: dataUri(base64), slot }] : []));
  }
  return c.inlinePhotos.map((base64) => ({ uri: dataUri(base64) }));
}

/** What logging did. */
export type Logged = {
  streak: Streak | null;
  /** The groups that didn't get it. */
  missed: string[];
  sharingChanged?: boolean;
  /**
   * Its photos as data, for trying those groups again (the files on this phone have new names
   * now). Photos that stayed in their slot keep it; the rest go without, so trying again posts
   * them to the groups that missed them.
   */
  photos: EditPhoto[];
};

/**
 * Logs or edits your quiet time for a day and updates the selected groups. Its photos go on this
 * phone as soon as your own copy is saved, before the groups, so a group that fails can't leave
 * them only on the server.
 */
export async function logQuietTime(
  db: Firestore,
  me: string,
  entry: { day: DayKey; passages: Passage[]; note: string | null; photos: readonly EditPhoto[]; addingTo?: CheckIn | null },
  sharing: Sharing,
): Promise<Logged> {
  const photos = await Promise.all(
    entry.photos.map(async (p) => ({ base64: await base64Of(p.uri), ...(p.slot === undefined ? {} : { slot: p.slot }) })),
  );
  const result = await saveWithSharing(db, me, { ...entry, photos }, sharing, () =>
    // The quiet time is saved by now; a phone that can't store the files only misses your copy.
    keepOnPhone(me, entry.day, photos.map((p) => p.base64)).catch(() => undefined),
  );
  noteLogged();
  return {
    ...result,
    photos: photos.map((p, i) => ({ uri: dataUri(p.base64), ...(p.slot === i ? { slot: i } : {}) })),
  };
}

/** After logging, names the groups that didn't get your quiet time, if any. */
export function tellMissed({ missed, sharingChanged }: Logged, groups: readonly Pick<Group, 'id' | 'name'>[]) {
  // Both editors have now kept the saved photos for retry. Refresh the switches
  // through the same conflict handler as a change detected before saving.
  if (sharingChanged) {
    throw new AppError('Your quiet time was saved. Sharing changed. Check the group switches before trying again.', 'sharing-changed');
  }
  if (missed.length === 0) return;
  const names = missed.map((gid) => groups.find((g) => g.id === gid)?.name ?? 'a group');
  Alert.alert(`Not shared with ${namesSentence(names, 3)}`, 'Your quiet time is saved. Try again to share it there.');
}

/** How long saving goes before the Log screens say it finishes once you're online. */
const SLOW_SAVE_MS = 10_000;

/**
 * For the Log screens. `stillHere()` is whether the screen is still open and in front, so a save
 * that lands late doesn't close the screen you've moved on to. `saving(work)` runs `work`.
 * Offline, Firestore keeps the write until the connection is back, while the app runs; so after
 * SLOW_SAVE_MS it says so, and closes the screen once you've read it.
 */
export function useLogScreen() {
  const navigation = useNavigation();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const stillHere = () => mounted.current && navigation.isFocused();
  const saving = async <T>(work: () => Promise<T>): Promise<T> => {
    const slow = setTimeout(() => {
      if (!stillHere()) return;
      Alert.alert('Still saving', 'Your quiet time finishes saving when you’re back online, as long as Wellspring stays open.', [
        { text: 'OK', onPress: () => stillHere() && router.back() },
      ]);
    }, SLOW_SAVE_MS);
    try {
      return await work();
    } finally {
      clearTimeout(slow);
    }
  };
  return { stillHere, saving };
}

/** Takes back your quiet time for a day everywhere, its photos on this phone too. */
export async function takeBackQuietTime(db: Firestore, me: string, day: DayKey, groupIds: readonly string[]): Promise<Streak> {
  const streak = await undoCheckIn(db, me, day, groupIds);
  removeFromPhone(me, day);
  return streak;
}
