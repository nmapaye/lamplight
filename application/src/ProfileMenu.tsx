// The menu under your picture on Home: who you are, then your profile, sharing and Settings.
import { Share, View } from 'react-native';
import { router } from 'expo-router';
import { liveStreak } from './domain/streaks.ts';
import { appInviteMessage } from './links.ts';
import { StatusAvatar } from './progress.tsx';
import { useReady } from './session.tsx';
import { CornerMenu, useAfterClose, useCloseSheet } from './sheets.tsx';
import { space } from './theme.ts';
import { Chevron, Divider, IconTile, Row, T, styles, type IconName } from './ui.tsx';

function MenuRow({ icon, title, go }: { icon: IconName; title: string; go: () => void }) {
  const close = useCloseSheet();
  return <Row leading={<IconTile icon={icon} tone="green" size={34} />} title={title} trailing={<Chevron />} onPress={() => { go(); close(); }} />;
}

export function ProfileMenu({ open, onClose, top }: { open: boolean; onClose: () => void; top: number }) {
  const { me, profile, today, todayCheckIn, photoOf } = useReady();
  const { after, onDismiss } = useAfterClose();
  const name = profile?.name ?? '';
  return (
    <CornerMenu open={open} onClose={onClose} top={top} onDismiss={onDismiss}>
      <View style={{ flexGrow: 1, padding: space.lg }}>
        <View style={[styles.row, { gap: space.md }]}>
          <StatusAvatar name={name} photo={photoOf(me)} done={todayCheckIn !== null} size={44} />
          <View style={{ flex: 1 }}>
            <T variant="heading" numberOfLines={1}>{name}</T>
            <T variant="caption" color="textSecondary">{liveStreak(profile?.streak, today)}-day streak</T>
          </View>
        </View>
        <View style={{ height: space.sm }} />
        <Divider />
        <View style={{ flexGrow: 1, justifyContent: 'space-evenly' }}>
          <MenuRow icon="person" title="View profile" go={() => after(() => router.push(`/person/${me}`))} />
          <MenuRow icon="square.and.arrow.up" title="Share" go={() => after(() => { if (profile) Share.share({ message: appInviteMessage(profile.friendCode) }).catch(() => undefined); })} />
          <MenuRow icon="gearshape" title="Settings" go={() => after(() => router.push('/settings'))} />
        </View>
      </View>
    </CornerMenu>
  );
}
