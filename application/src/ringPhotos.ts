// Personal rings use the same local originals as the editor. The ring's Image uses cover
// to crop in memory. Never write another source file or thumbnail outside deletion cleanup.
import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { getCheckInPhotos, photosShared } from './backend/checkins.ts';
import type { CheckIn } from './backend/types.ts';
import { dataUri, usePhonePhotos } from './phonePhotos.ts';

type RemotePhoto = { db: Firestore; key: string; uri: string };

export function useRingPhoto(db: Firestore | null, checkIn: CheckIn | null | undefined, diameter: number): string | null {
  const [remote, setRemote] = useState<RemotePhoto | null>(null);
  const own = db && checkIn && !checkIn.groupId && diameter > 0 ? checkIn : null;
  const uid = own?.uid ?? '';
  const originals = usePhonePhotos(uid, own?.day ?? '', !!own && own.photoCount > 0);
  const local = own && (originals.length === own.photoCount || !photosShared(own)) ? originals[0] : null;
  const id = own?.id ?? '';
  const key = own && !local && photosShared(own)
    ? JSON.stringify([uid, id, own.day, own.photosPostedAt?.toMillis(), own.photoCount])
    : '';
  if (remote && (remote.db !== db || remote.key !== key)) setRemote(null);
  useEffect(() => {
    if (!key || !db) return;
    let live = true;
    // Only the first slot is displayed. Don't read the other two photos.
    void getCheckInPhotos(db, { uid, id, photoCount: 1 })
      .then(([first]) => {
        if (live && first) setRemote({ db, key, uri: dataUri(first) });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [db, id, key, uid]);
  if (!own) return null;
  if (local) return local;
  if (key && remote?.db === db && remote.key === key) return remote.uri;
  return own.inlinePhotos[0] ? dataUri(own.inlinePhotos[0]) : null;
}
