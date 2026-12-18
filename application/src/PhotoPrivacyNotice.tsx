import { Alert, View } from 'react-native';
import { LIMITS } from './backend/types.ts';
import { PHOTO_NOTICE } from './quietTime.ts';
import { space } from './theme.ts';
import { IconButton, T, styles } from './ui.tsx';

export function PhotoPrivacyNotice() {
  return (
    <View style={[styles.row, { gap: space.xs }]}>
      <T variant="caption" color="textSecondary" style={{ flex: 1 }}>
        Shared photos are visible to friends and groups for {LIMITS.photoDays} days.
      </T>
      <IconButton
        icon="info.circle"
        label="Photo privacy details"
        color="skyText"
        onPress={() => Alert.alert('Photo privacy', PHOTO_NOTICE)}
      />
    </View>
  );
}
