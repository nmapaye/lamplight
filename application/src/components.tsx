// Pieces that more than one screen uses: a group's card, a check-in card, and the week strip.
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { Firestore } from 'firebase/firestore';
import * as Haptics from 'expo-haptics';
import { react } from './backend/checkins.ts';
import { REACTIONS, type CheckIn, type Group } from './backend/types.ts';
import { relativeDay, shortWeekday, type DayKey } from './domain/dates.ts';
import { MAX_GROUP_SIZE } from './domain/groups.ts';
import { formatPassage } from './domain/passages.ts';
import { liveStreak } from './domain/streaks.ts';
import { act } from './act.ts';
import { radius, space } from './theme.ts';
import { Avatar, Card, Icon, PhotoGrid, Pill, T, styles, useTheme } from './ui.tsx';

export function StreakBadge({ count, label }: { count: number; label?: string }) {
  return (
    <View style={[styles.row, { gap: 4 }]} accessibilityLabel={`${count} day streak${label ? ` ${label}` : ''}`}>
      <Icon name="flame.fill" size={16} color={count > 0 ? 'lamp' : 'inkFaint'} />
      <T variant="bodyStrong" color={count > 0 ? 'ink' : 'inkFaint'}>{count}</T>
    </View>
  );
}

export function AvatarRow({ uids, done, nameOf, size = 30, max = 8 }: {
  uids: readonly string[];
  done: ReadonlySet<string>;
  nameOf: (uid: string) => string;
  size?: number;
  max?: number;
}) {
  const shown = uids.slice(0, max);
  return (
    <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
      {shown.map((u) => (
        <Avatar key={u} uid={u} name={nameOf(u)} size={size} done={done.has(u)} />
      ))}
      {uids.length > max ? <T variant="caption" color="inkSoft">+{uids.length - max}</T> : null}
    </View>
  );
}

export function GroupCard({ group, todayReaders, today, nameOf }: {
  group: Group;
  todayReaders: readonly string[];
  today: DayKey;
  nameOf: (uid: string) => string;
}) {
  const done = new Set(todayReaders.filter((u) => group.memberIds.includes(u)));
  const all = done.size === group.memberIds.length;
  return (
    <Card onPress={() => router.push(`/group/${group.id}`)} accessibilityLabel={`Open ${group.name}`}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <T variant="heading" style={{ flex: 1 }} numberOfLines={1}>{group.name}</T>
        <StreakBadge count={liveStreak(group.streak, today)} label="for the group" />
      </View>
      <View style={{ marginTop: space.md }}>
        <AvatarRow uids={group.memberIds} done={done} nameOf={nameOf} />
      </View>
      <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.md }]}>
        <T variant="caption" color={all ? 'done' : 'inkSoft'}>
          {all ? 'Everyone read today' : `${done.size} of ${group.memberIds.length} read today`}
        </T>
        <T variant="caption" color="inkFaint">{group.memberIds.length} of {MAX_GROUP_SIZE}</T>
      </View>
    </Card>
  );
}

export function WeekStrip({ days, done, today }: { days: readonly DayKey[]; done: ReadonlySet<DayKey>; today: DayKey }) {
  const { palette } = useTheme();
  return (
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      {days.map((d) => {
        const isDone = done.has(d);
        const isToday = d === today;
        return (
          <View key={d} style={{ alignItems: 'center', gap: 6 }} accessibilityLabel={`${shortWeekday(d)}${isDone ? ', read' : ''}`}>
            <T variant="caption" color={isToday ? 'ink' : 'inkFaint'}>{shortWeekday(d).slice(0, 1)}</T>
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: isDone ? palette.done : palette.cardAlt,
                borderWidth: isToday ? 2 : 0,
                borderColor: palette.lamp,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isDone ? <Icon name="checkmark" size={14} color="card" /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function ReactionBar({ db, checkIn, groupId, me }: { db: Firestore; checkIn: CheckIn; groupId: string; me: string }) {
  const { palette } = useTheme();
  const reactions = checkIn.reactions ?? {};
  const mine = reactions[me] ?? null;
  return (
    <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
      {REACTIONS.map((emoji) => {
        const count = Object.values(reactions).filter((r) => r === emoji).length;
        const selected = mine === emoji;
        return (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={`${emoji} ${count}`}
            accessibilityState={{ selected }}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              act(() => react(db, me, groupId, checkIn.id, selected ? null : emoji));
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: radius.pill,
              backgroundColor: selected ? palette.lamp : palette.cardAlt,
            }}
          >
            <T>{emoji}</T>
            {count > 0 ? <T variant="caption" color={selected ? 'onLamp' : 'inkSoft'} style={{ marginLeft: 4 }}>{count}</T> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function CheckInCard({ db, checkIn, groupId, me, today, nameOf, showComments = true, groupName }: {
  db: Firestore;
  checkIn: CheckIn;
  groupId: string;
  me: string;
  today: DayKey;
  nameOf: (uid: string) => string;
  showComments?: boolean;
  groupName?: string;
}) {
  const name = checkIn.uid === me ? 'You' : nameOf(checkIn.uid);
  const comments = checkIn.commentCount ?? 0;
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${name}'s check-in`}
        onPress={() => router.push(`/group/${groupId}/checkin/${checkIn.id}`)}
        disabled={!showComments}
      >
        <View style={[styles.row, { gap: space.md }]}>
          <Avatar uid={checkIn.uid} name={nameOf(checkIn.uid)} size={40} />
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">{name}</T>
            <T variant="caption" color="inkSoft">
              {relativeDay(checkIn.day, today)}{groupName ? ` · ${groupName}` : ''}
            </T>
          </View>
          {checkIn.passage ? <Pill label={formatPassage(checkIn.passage)} tone="soft" /> : null}
        </View>
        {checkIn.photos.length > 0 ? <View style={{ marginTop: space.sm }}><PhotoGrid photos={checkIn.photos} /></View> : null}
        {checkIn.note ? <T style={{ marginTop: space.sm }}>{checkIn.note}</T> : null}
      </Pressable>
      <View style={{ marginTop: space.md }}>
        <ReactionBar db={db} checkIn={checkIn} groupId={groupId} me={me} />
      </View>
      {showComments ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/group/${groupId}/checkin/${checkIn.id}`)}
          style={[styles.row, { marginTop: space.md, gap: 6 }]}
        >
          <Icon name="bubble.left" size={16} color="inkSoft" />
          <T variant="caption" color="inkSoft">
            {comments === 0 ? 'Comment' : comments === 1 ? '1 comment' : `${comments} comments`}
          </T>
        </Pressable>
      ) : null}
    </Card>
  );
}
