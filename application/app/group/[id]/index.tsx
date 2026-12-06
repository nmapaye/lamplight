import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../../../src/act.ts';
import { shareCheckInWithGroup, watchGroupCheckIns } from '../../../src/backend/checkins.ts';
import { sendMessage } from '../../../src/backend/messages.ts';
import type { CheckIn } from '../../../src/backend/types.ts';
import { CheckInCard, StreakBadge } from '../../../src/components.tsx';
import { addDays, shortWeekday, weekOf } from '../../../src/domain/dates.ts';
import { MAX_GROUP_SIZE, seatsLeft } from '../../../src/domain/groups.ts';
import { liveStreak } from '../../../src/domain/streaks.ts';
import { useReady } from '../../../src/session.tsx';
import { radius, space } from '../../../src/theme.ts';
import { Avatar, Button, Card, Icon, Screen, SectionTitle, T, styles, useTheme } from '../../../src/ui.tsx';

function AddMemberTile({ groupId, full }: { groupId: string; full: boolean }) {
  const { palette } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={full ? 'Group is full' : 'Add member'}
      disabled={full}
      onPress={() => router.push(`/group/${groupId}/add`)}
      style={({ pressed }) => ({ width: 72, alignItems: 'center', opacity: full ? 0.4 : pressed ? 0.7 : 1 })}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          borderWidth: 2,
          borderStyle: 'dashed',
          borderColor: palette.lampText,
          backgroundColor: palette.cardAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="plus" size={22} color="lampText" />
      </View>
      <T variant="caption" color="lampText" style={{ marginTop: 6, fontWeight: '700' }}>{full ? 'Full' : 'Add'}</T>
    </Pressable>
  );
}

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, today, nameOf, todayCheckIn, loadProfiles } = useReady();
  const { palette } = useTheme();
  const group = groups.find((g) => g.id === id);
  const [items, setItems] = useState<CheckIn[]>([]);
  const [sharing, setSharing] = useState(false);
  const [reminding, setReminding] = useState(false);
  const week = weekOf(today);
  const from = addDays(today, -13) < week[0] ? addDays(today, -13) : week[0];

  useEffect(() => {
    if (!id) return;
    return watchGroupCheckIns(db, id, from, setItems);
  }, [db, id, from]);

  useEffect(() => {
    if (group) loadProfiles(group.memberIds);
  }, [group, loadProfiles]);

  if (!group) {
    return (
      <Screen padTop={false}>
        <Stack.Screen options={{ title: '' }} />
        <T variant="heading">You’ve left this group, or its owner closed it.</T>
        <Button label="Back to Today" kind="secondary" onPress={() => router.navigate('/')} style={{ marginTop: space.lg }} />
      </Screen>
    );
  }

  const members = [...group.memberIds].sort((a, b) => (a === me ? -1 : b === me ? 1 : nameOf(a).localeCompare(nameOf(b))));
  const readToday = new Set(items.filter((c) => c.day === today).map((c) => c.uid));
  const marks = new Set(items.map((c) => `${c.uid}_${c.day}`));
  const left = seatsLeft(group.memberIds.length);
  const sharedHere = readToday.has(me);
  const canRemind = group.memberIds.some((uid) => uid !== me && !readToday.has(uid));

  return (
    <Screen padTop={false}>
      <Stack.Screen
        options={{
          title: group.name,
          headerRight: () => (
            <View style={[styles.row, { gap: space.lg }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Group chat" hitSlop={10} onPress={() => router.push(`/group/${group.id}/chat`)}>
                <Icon name="bubble.left.and.bubble.right" size={22} color="lampText" />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Group settings" hitSlop={10} onPress={() => router.push(`/group/${group.id}/settings`)}>
                <Icon name="gearshape" size={22} color="lampText" />
              </Pressable>
            </View>
          ),
        }}
      />

      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <T color="inkSoft">
          {readToday.size === group.memberIds.length ? 'Everyone read today' : `${readToday.size} of ${group.memberIds.length} read today`}
        </T>
        <StreakBadge count={liveStreak(group.streak, today)} label="for the group" />
      </View>

      {/* Members, with the add tile always in view. */}
      <Card style={{ borderColor: palette.lamp, borderWidth: 1.5 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <T variant="heading">Members</T>
          <T variant="bodyStrong" color={left === 0 ? 'inkSoft' : 'lampText'}>{group.memberIds.length} of {MAX_GROUP_SIZE}</T>
        </View>
        <View style={[styles.row, { flexWrap: 'wrap', marginTop: space.md, rowGap: space.md }]}>
          {members.map((u) => (
            <Pressable
              key={u}
              accessibilityRole="button"
              onPress={() => u !== me && router.push(`/person/${u}`)}
              style={{ width: 72, alignItems: 'center' }}
            >
              <Avatar uid={u} name={nameOf(u)} size={52} done={readToday.has(u)} />
              <T variant="caption" numberOfLines={1} style={{ marginTop: 6, maxWidth: 68 }}>
                {u === me ? 'You' : nameOf(u).split(/\s+/)[0]}
              </T>
            </Pressable>
          ))}
          <AddMemberTile groupId={group.id} full={left === 0} />
        </View>
        <Button
          label={left === 0 ? 'Group is full' : 'Add member'}
          icon="person.badge.plus"
          disabled={left === 0}
          onPress={() => router.push(`/group/${group.id}/add`)}
          style={{ marginTop: space.lg }}
        />
        <T variant="caption" color="inkSoft" align="center" style={{ marginTop: space.sm }}>
          {left === 0 ? 'Twelve is the most a group holds.' : `Add friends straight in, or share the code ${group.inviteCode}. ${left} ${left === 1 ? 'seat' : 'seats'} left.`}
        </T>
      </Card>

      {!todayCheckIn ? (
        <Button label="Check in for today" icon="checkmark" kind="secondary" onPress={() => router.push('/check-in')} style={{ marginTop: space.md }} />
      ) : !sharedHere ? (
        <Button
          label="Share today’s check-in here"
          kind="secondary"
          busy={sharing}
          onPress={() => act(() => shareCheckInWithGroup(db, me, today, group.id), setSharing)}
          style={{ marginTop: space.md }}
        />
      ) : null}
      {canRemind ? (
        <Button
          label="Remind the group"
          kind="quiet"
          busy={reminding}
          onPress={() => confirm(
            'Send a reading reminder?',
            `This posts “A reminder to check in when you’ve finished reading today.” in ${group.name}’s chat.`,
            'Send reminder',
            () => { void act(() => sendMessage(db, me, group.id, 'A reminder to check in when you’ve finished reading today.'), setReminding); },
            false,
          )}
        />
      ) : null}

      <SectionTitle
        action={<Button label="Goal and recap" kind="quiet" onPress={() => router.push(`/group/${group.id}/week`)} />}
      >
        This week
      </SectionTitle>
      <Card>
        <View style={[styles.row, { marginBottom: space.sm }]}>
          <View style={{ width: 84 }} />
          {week.map((d) => (
            <T key={d} variant="caption" color={d === today ? 'ink' : 'inkFaint'} align="center" style={{ flex: 1 }}>
              {shortWeekday(d).slice(0, 1)}
            </T>
          ))}
        </View>
        {members.map((u) => (
          <View key={u} style={[styles.row, { paddingVertical: 5 }]}>
            <T variant="caption" numberOfLines={1} style={{ width: 84 }}>{u === me ? 'You' : nameOf(u).split(/\s+/)[0]}</T>
            {week.map((d) => {
              const done = marks.has(`${u}_${d}`);
              return (
                <View key={d} style={{ flex: 1, alignItems: 'center' }}>
                  <View
                    accessibilityLabel={`${nameOf(u)} ${shortWeekday(d)} ${done ? 'read' : ''}`}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: radius.sm,
                      backgroundColor: done ? palette.done : d > today ? 'transparent' : palette.cardAlt,
                      borderWidth: d > today ? 1 : 0,
                      borderColor: palette.divider,
                    }}
                  />
                </View>
              );
            })}
          </View>
        ))}
      </Card>

      <SectionTitle>Check-ins</SectionTitle>
      <Button
        label="Group history"
        kind="secondary"
        onPress={() => router.push({ pathname: '/history', params: { groupId: group.id } })}
      />
      {items.length === 0 ? (
        <Card>
          <T color="inkSoft">Check-ins from the last two weeks show here, with reactions and comments.</T>
        </Card>
      ) : (
        items.map((c) => (
          <CheckInCard key={c.id} db={db} checkIn={c} groupId={group.id} me={me} today={today} nameOf={nameOf} />
        ))
      )}
    </Screen>
  );
}
