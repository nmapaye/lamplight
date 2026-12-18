// The photo inside one of your done rings: a small copy of the day's first one.
import type { Firestore } from 'firebase/firestore';
import type { CheckIn } from './backend/types.ts';
import { dataUri } from './phonePhotos.ts';
import { RING_WIDTH, usePhotos } from './thumbs.ts';

export function useRingPhoto(db: Firestore | null, checkIn: CheckIn | null | undefined, diameter: number): string | null {
  const own = db && checkIn && !checkIn.groupId && diameter > 0 ? checkIn : null;
  const photos = usePhotos(db, own, { count: 1, width: RING_WIDTH, mine: true, wanted: true });
  if (!own) return null;
  return photos?.small[0] ?? (own.inlinePhotos[0] ? dataUri(own.inlinePhotos[0]) : null);
}
