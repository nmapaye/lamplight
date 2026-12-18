// A quiet time's photos. In lists they're small copies, kept on the phone; where an entry is
// opened (`full`), the small copy holds the place until the full photo has loaded. Yours come
// from your phone, so you keep seeing them after they leave the server. Anyone else's are read
// from the server once they scroll into view, while their LIMITS.photoDays last. Photos stored
// inside check-ins from older builds show as they are.
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { CheckIn } from './backend/types.ts';
import { useOnScreen } from './onScreen.ts';
import { dataUri } from './phonePhotos.ts';
import { useReady } from './session.tsx';
import { listWidth, usePhotos } from './thumbs.ts';
import { Photos } from './ui.tsx';

export function CheckInPhotos({ checkIn, height = 220, full = false, style }: {
  checkIn: CheckIn;
  height?: number;
  /** The entry itself is open, not a row in a list. */
  full?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { db, me } = useReady();
  const { ref, onLayout, seen } = useOnScreen();
  const photos = usePhotos(db, checkIn, { width: listWidth(checkIn.photoCount), mine: checkIn.uid === me, wanted: seen, withFull: full });
  if (!photos) {
    if (checkIn.inlinePhotos.length === 0) return null;
    return <View style={style}><Photos uris={checkIn.inlinePhotos.map(dataUri)} height={height} /></View>;
  }
  if (photos.small.length === 0) return null;
  return (
    <View ref={ref} onLayout={onLayout} style={style}>
      <Photos uris={photos.small} full={full ? photos.full : undefined} height={height} />
    </View>
  );
}
