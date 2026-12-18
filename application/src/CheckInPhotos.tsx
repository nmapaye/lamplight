// A quiet time's photos. Your own show from your phone, so you keep seeing them after they
// leave the server. Anyone else's are read from the server once they scroll into view, while
// their LIMITS.photoDays last. Photos stored inside check-ins from older builds show as they are.
import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { checkInRef, getCheckInPhotos, photosShared } from './backend/checkins.ts';
import type { CheckIn } from './backend/types.ts';
import { useOnScreen } from './onScreen.ts';
import { dataUri, usePhonePhotos } from './phonePhotos.ts';
import { useReady } from './session.tsx';
import { palette, radius } from './theme.ts';
import { Photos } from './ui.tsx';

type Props = { checkIn: CheckIn; height?: number; style?: StyleProp<ViewStyle> };

export function CheckInPhotos({ checkIn, height = 220, style }: Props) {
  const { me } = useReady();
  const mine = checkIn.uid === me;
  const onPhone = usePhonePhotos(me, checkIn.day, mine && checkIn.photoCount > 0);
  const shared = photosShared(checkIn);
  if (onPhone.length > 0 && (onPhone.length === checkIn.photoCount || !shared)) {
    return <View style={style}><Photos uris={onPhone} height={height} /></View>;
  }
  if (shared) return <ServerPhotos checkIn={checkIn} height={height} style={style} />;
  if (checkIn.inlinePhotos.length === 0) return null;
  return <View style={style}><Photos uris={checkIn.inlinePhotos.map(dataUri)} height={height} /></View>;
}

// Photos already read, by check-in and posting time, so scrolling back doesn't read them again.
const fetched = new Map<string, string[]>();
const REMEMBERED = 24;

function remember(key: string, uris: string[]) {
  fetched.delete(key);
  fetched.set(key, uris);
  if (fetched.size > REMEMBERED) fetched.delete(fetched.keys().next().value!);
}

function ServerPhotos({ checkIn, height, style }: Props & { height: number }) {
  const { db } = useReady();
  const { ref, onLayout, seen } = useOnScreen();
  const key = `${checkInRef(db, checkIn).path}@${checkIn.photosPostedAt?.toMillis()}/${checkIn.photoCount}`;
  const [loaded, setLoaded] = useState<{ key: string; uris: string[] } | null>(null);
  const uris = loaded?.key === key ? loaded.uris : fetched.get(key);

  useEffect(() => {
    if (!seen || fetched.has(key)) return;
    let live = true;
    getCheckInPhotos(db, checkIn).then(
      (found) => {
        const shown = found.filter((p): p is string => p !== null).map(dataUri);
        remember(key, shown);
        if (live) setLoaded({ key, uris: shown });
      },
      () => {
        if (live) setLoaded({ key, uris: [] });
      },
    );
    return () => {
      live = false;
    };
    // `key` stands for the check-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, key, seen]);

  if (uris && uris.length === 0) return null;
  return (
    <View ref={ref} onLayout={onLayout} style={style}>
      {uris ? (
        <Photos uris={uris} height={height} />
      ) : (
        <View
          accessibilityLabel="Loading photos"
          style={{ height: checkIn.photoCount === 1 ? height : Math.round(height * 0.75), borderRadius: radius.control, backgroundColor: palette.track }}
        />
      )}
    </View>
  );
}
