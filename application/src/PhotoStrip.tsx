// The photos on a quiet time being logged: tap one to delete it, or the dashed "+" for more.
import { Alert, Image, Pressable, View } from 'react-native';
import type { EditPhoto } from './quietTime.ts';
import { palette, radius, space } from './theme.ts';
import { Icon, styles } from './ui.tsx';

const THUMB = 76;

/** Asks before a photo goes. */
export function confirmDeletePhoto(onDelete: () => void) {
  Alert.alert('Delete this photo?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onDelete },
  ]);
}

export function PhotoStrip({ photos, canAdd, onAdd, onDelete }: {
  photos: readonly EditPhoto[];
  canAdd: boolean;
  onAdd: () => void;
  onDelete: (index: number) => void;
}) {
  return (
    <View style={[styles.row, { gap: space.sm, flexWrap: 'wrap' }]}>
      {photos.map((p, i) => (
        <Pressable key={`${i}-${p.slot ?? 'new'}-${p.uri.length}`} accessibilityRole="button" accessibilityLabel={`Photo ${i + 1}. Delete`} onPress={() => confirmDeletePhoto(() => onDelete(i))}>
          <Image source={{ uri: p.uri }} style={{ width: THUMB, height: THUMB, borderRadius: radius.control }} />
        </Pressable>
      ))}
      {canAdd ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photos"
          onPress={onAdd}
          style={({ pressed }) => [
            { width: THUMB, height: THUMB, borderRadius: radius.control, borderWidth: 1.5, borderStyle: 'dashed', borderColor: palette.statusGray, alignItems: 'center', justifyContent: 'center' },
            pressed && styles.pressed,
          ]}
        >
          <Icon name="plus" size={22} color="accent" />
        </Pressable>
      ) : null}
    </View>
  );
}
