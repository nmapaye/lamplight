import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { GroupCard, StreakBadge, WeekStrip } from '../../src/components.tsx';
import { weekOf } from '../../src/domain/dates.ts';
import { formatPassage } from '../../src/domain/passages.ts';
import { liveStreak } from '../../src/domain/streaks.ts';
import { useReady } from '../../src/session.tsx';
import { radius, space } from '../../src/theme.ts';
import { Button, Card, Empty, Icon, PhotoGrid, Screen, SectionTitle, T, styles, useTheme } from '../../src/ui.tsx';

function dateLine() {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

export default function Today() {
  const { profile, today, todayCheckIn, myCheckIns, groups, groupToday, nameOf } = useReady();
  const { palette } = useTheme();
  const streak = liveStreak(profile?.streak, today);
  const myDays = new Set(myCheckIns.map((c) => c.day));

  return (
    <Screen>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <T variant="caption" color="inkSoft">{dateLine()}</T>
          <T variant="title">Today</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={() => router.push('/settings')}
          hitSlop={12}
          style={{ padding: space.sm }}
        >
          <Icon name="gearshape" size={24} color="inkSoft" />
        </Pressable>
      </View>

      {todayCheckIn ? (
        <Card style={{ borderColor: palette.done }} onPress={() => router.push('/check-in')} accessibilityLabel="Edit today's check-in">
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <View style={[styles.row, { gap: space.sm }]}>
              <Icon name="checkmark.circle.fill" size={22} color="done" />
              <T variant="bodyStrong" color="done">You read today</T>
            </View>
            <StreakBadge count={streak} label="for you" />
          </View>
          {todayCheckIn.passage ? <T variant="heading" style={{ marginTop: space.md }}>{formatPassage(todayCheckIn.passage)}</T> : null}
          {todayCheckIn.photos.length > 0 ? <View style={{ marginTop: space.sm }}><PhotoGrid photos={todayCheckIn.photos} compact /></View> : null}
          {todayCheckIn.note ? <T color="inkSoft" style={{ marginTop: space.sm }} numberOfLines={3}>{todayCheckIn.note}</T> : null}
          <T variant="caption" color="lampText" style={{ marginTop: space.md }}>Tap to edit</T>
        </Card>
      ) : (
        <View style={{ backgroundColor: palette.night, borderRadius: radius.lg, padding: space.xl, marginTop: space.md }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <T variant="label" style={{ color: palette.onNight, opacity: 0.7 }}>Today’s reading</T>
            <View style={[styles.row, { gap: 4 }]}>
              <Icon name="flame.fill" size={16} color="lamp" />
              <T variant="bodyStrong" style={{ color: palette.onNight }}>{streak}</T>
            </View>
          </View>
          <T variant="heading" style={{ color: palette.onNight, marginTop: space.md }}>
            {streak > 0 ? `Keep your ${streak}-day streak going` : 'Read, then check in'}
          </T>
          <T style={{ color: palette.onNight, opacity: 0.8, marginTop: space.xs }}>
            Your groups see your check-in as soon as you save it.
          </T>
          <Button label="Check in" icon="checkmark" onPress={() => router.push('/check-in')} style={{ marginTop: space.lg }} />
        </View>
      )}

      <Card>
        <WeekStrip days={weekOf(today)} done={myDays} today={today} />
      </Card>
      <Button label="Reading history" kind="secondary" onPress={() => router.push('/history')} style={{ marginTop: space.md }} />
      <Button label="Read the Bible" kind="secondary" onPress={() => router.push('/scripture')} style={{ marginTop: space.sm }} />

      <SectionTitle
        action={
          groups.length > 0 ? (
            <View style={[styles.row, { gap: space.lg }]}>
              <Pressable accessibilityRole="button" onPress={() => router.push('/join')} hitSlop={8}>
                <T variant="bodyStrong" color="lampText">Join</T>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => router.push('/new-group')} hitSlop={8}>
                <T variant="bodyStrong" color="lampText">New</T>
              </Pressable>
            </View>
          ) : undefined
        }
      >
        Your groups
      </SectionTitle>

      {groups.length === 0 ? (
        <Empty title="Read together" body="Start a group and add up to 12 friends, or join one with a code someone sent you.">
          <Button label="Start a group" icon="plus" onPress={() => router.push('/new-group')} />
          <Button label="Join with a code" kind="secondary" onPress={() => router.push('/join')} style={{ marginTop: space.sm }} />
        </Empty>
      ) : (
        groups.map((g) => (
          <GroupCard
            key={g.id}
            group={g}
            today={today}
            nameOf={nameOf}
            todayReaders={(groupToday[g.id] ?? []).map((c) => c.uid)}
          />
        ))
      )}
    </Screen>
  );
}
