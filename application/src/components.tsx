// Pieces that more than one screen uses: a group's card, the empty groups card and the sheet to
// join or create a group, a QT's card, reading links and the reaction bar.
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { Firestore } from 'firebase/firestore';
import * as Haptics from 'expo-haptics';
import { countCommentsBy, react } from './backend/checkins.ts';
import type { MyGroup } from './backend/groups.ts';
import { REACTIONS, type CheckIn } from './backend/types.ts';
import { completionKey, groupDayCompletion } from './domain/completion.ts';
import { relativeDay, type DayKey } from './domain/dates.ts';
import { formatPassage, type Passage } from './domain/passages.ts';
import { act } from './act.ts';
import { ChangingText, GroupAvatar, GroupProgressBar, Streak } from './progress.tsx';
import { useHeld } from './motion.ts';
import { useGroupToday, useReady } from './session.tsx';
import { BottomSheet, useAfterClose } from './sheets.tsx';
import { completion, palette, radius, space } from './theme.ts';
import { CheckInPhotos } from './CheckInPhotos.tsx';
import { Avatar, Button, Card, Icon, T, styles } from './ui.tsx';

/** "12 of 40 done today", or "Everyone's done today", for VoiceOver. */
export function readersLine(readers: number, count: number | null): string {
  if (count === null) return readers === 1 ? '1 done today' : `${readers} done today`;
  if (count > 0 && readers >= count) return 'Everyone’s done today';
  return `${readers} of ${count} done today`;
}

/** The sheet to join a group with a code or create one. Render `sheet`; call `open` to show it. */
export function useAddGroupSheet(): { open: () => void; sheet: React.ReactNode } {
  const [shown, setShown] = useState(false);
  const { after, onDismiss } = useAfterClose();
  const go = (path: '/join' | '/new-group') => {
    after(() => router.push(path));
    setShown(false);
  };
  const sheet = (
    <BottomSheet openKey={shown || null} onClose={() => setShown(false)} onDismiss={onDismiss} title="Add a group" contentStyle={{ paddingHorizontal: space.xl, gap: space.sm }}>
      <Button label="Join a group" icon="person.2.badge.plus" onPress={() => go('/join')} />
      <Button label="Create a group" icon="plus" kind="secondary" onPress={() => go('/new-group')} />
    </BottomSheet>
  );
  return { open: () => setShown(true), sheet };
}

/** Stands in for your groups while you have none: a dashed outline that opens the add sheet. */
export function EmptyGroupsCard({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add or join a group"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { borderStyle: 'dashed', borderWidth: 1.5, borderColor: palette.statusGray, paddingVertical: space.xl },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.row, { justifyContent: 'center', gap: space.sm }]}>
        <Icon name="plus" size={18} color="accent" />
        <T variant="bodyStrong" color="textSecondary">Add or join a group</T>
      </View>
    </Pressable>
  );
}

/** One group, with its streak under its picture. Home, People and the All groups pop-out share it. */
export function GroupCard({ group, onPress, trailing }: {
  group: MyGroup;
  onPress?: () => void;
  trailing?: React.ReactNode;
}) {
  const { me, today } = useReady();
  const { readers, count, periods, streak, ready } = useGroupToday(group.id);
  const live = groupDayCompletion(periods, readers, today, me, count);
  // Out of view the card holds what it showed; after you log, it moves a moment after your ring.
  const progress = useHeld(live, completionKey);
  const accessibilityLabel = `Open ${group.name}. ${streak}-day group streak. ${readersLine(progress.readers.length, progress.total)}. ${progress.mine ? 'You did your part.' : 'You haven’t logged for this group.'}`;
  return (
    <Card fill={completion.groupCardFill} style={{ marginTop: space.sm, paddingVertical: completion.groupCardPaddingY, paddingHorizontal: completion.groupCardPaddingX }}>
      <View style={[styles.row, { gap: space.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={onPress ?? (() => router.push(`/group/${group.id}`))}
          style={({ pressed }) => [{ flex: 1 }, pressed && styles.pressed]}
        >
          <View style={[styles.row, { gap: space.md }]}>
            <View style={{ alignItems: 'center', gap: space.xs, width: completion.groupAvatar }}>
              <GroupAvatar id={group.id} name={group.name} photo={group.photo} size={completion.groupAvatar} />
              <Streak count={streak} size="sm" label="for the group" />
            </View>
            <View style={{ flex: 1, gap: space.sm }}>
              <View style={[styles.row, { justifyContent: 'space-between', gap: space.sm }]}>
                <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{group.name}</T>
                <ChangingText text={`${progress.readers.length} of ${progress.total}`} variant="caption" color="textSecondary" style={{ fontSize: completion.dayText }} />
              </View>
              <GroupProgressBar id={`bar:${group.id}`} share={progress.share} mine={progress.mine} ready={ready && completionKey(progress) === completionKey(live)} />
            </View>
          </View>
        </Pressable>
        {trailing}
      </View>
    </Card>
  );
}

/** Opens the first chapter of a passage in the Bible reader. */
export function useOpenReading() {
  return (passage: Passage) => {
    router.push({ pathname: '/scripture', params: { book: passage.book, chapter: String(passage.from) } });
  };
}

/** Passages as tappable pills that open the reading. */
export function PassagePills({ passages }: { passages: readonly Passage[] }) {
  const open = useOpenReading();
  if (passages.length === 0) return null;
  return (
    <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
      {passages.map((p) => (
        <Pressable
          key={`${p.book}${p.from}${p.to}`}
          accessibilityRole="link"
          accessibilityLabel={`Read ${formatPassage(p)}`}
          onPress={() => open(p)}
          style={({ pressed }) => [styles.row, { gap: space.xs, backgroundColor: palette.track, borderRadius: radius.round, paddingHorizontal: space.md, paddingVertical: space.xs }, pressed && styles.pressed]}
        >
          <Icon name="book" size={12} color="accent" />
          <T variant="captionStrong">{formatPassage(p)}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function ReactionPicker({ reactions, me, onPick }: {
  reactions: Readonly<Record<string, string>>;
  me: string;
  onPick: (emoji: string | null) => void;
}) {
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
              onPick(selected ? null : emoji);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: 34,
              paddingHorizontal: space.md,
              borderRadius: radius.round,
              backgroundColor: selected ? palette.accent : palette.track,
            }}
          >
            <T>{emoji}</T>
            {count > 0 ? <T variant="caption" color={selected ? 'onAccent' : 'textSecondary'} style={{ marginLeft: 4 }}>{count}</T> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function ReactionBar({ db, checkIn, groupId, me }: { db: Firestore; checkIn: CheckIn; groupId: string; me: string }) {
  return (
    <ReactionPicker
      reactions={checkIn.reactions ?? {}}
      me={me}
      onPick={(emoji) => act(() => react(db, me, groupId, checkIn.id, emoji))}
    />
  );
}

export function CheckInCard({ db, checkIn, groupId, me, today, nameOf, photoOf, showComments = true, groupName, flat }: {
  db: Firestore;
  checkIn: CheckIn;
  groupId: string;
  me: string;
  today: DayKey;
  nameOf: (uid: string) => string;
  photoOf?: (uid: string) => string | null;
  showComments?: boolean;
  groupName?: string;
  /** Inside another card: no card of its own, a line above instead. */
  flat?: boolean;
}) {
  const name = checkIn.uid === me ? 'You' : nameOf(checkIn.uid);
  const Frame = flat ? FlatFrame : Card;
  return (
    <Frame>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${name}'s quiet time`}
        onPress={() => router.push(`/group/${groupId}/checkin/${checkIn.id}`)}
        disabled={!showComments}
      >
        <View style={[styles.row, { gap: space.md }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Open ${name}'s profile`} onPress={() => router.push(`/person/${checkIn.uid}`)}>
            <Avatar name={nameOf(checkIn.uid)} size={40} photo={photoOf?.(checkIn.uid)} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">{name}</T>
            <T variant="caption" color="textSecondary">
              {relativeDay(checkIn.day, today)}{groupName ? ` · ${groupName}` : ''}
            </T>
          </View>
        </View>
        <CheckInPhotos checkIn={checkIn} full={!showComments} style={{ marginTop: space.md }} />
        {checkIn.passages.length ? <View style={{ marginTop: space.md }}><PassagePills passages={checkIn.passages} /></View> : null}
        {checkIn.note ? <T style={{ marginTop: space.md }}>{checkIn.note}</T> : null}
      </Pressable>
      <View style={{ marginTop: space.md }}>
        <ReactionBar db={db} checkIn={checkIn} groupId={groupId} me={me} />
      </View>
      {showComments ? <CommentLink db={db} checkIn={checkIn} groupId={groupId} /> : null}
    </Frame>
  );
}

/** Comments by blocked people on each quiet time, keyed by group, quiet time, comment count and who's blocked. */
const blockedComments = new Map<string, number>();

/**
 * "3 comments" under a quiet time. Comments by people you blocked aren't counted, as the quiet
 * time's page doesn't show them; until the server has counted those, it says "Comments".
 */
function CommentLink({ db, checkIn, groupId }: { db: Firestore; checkIn: CheckIn; groupId: string }) {
  const { blocked } = useReady();
  const total = checkIn.commentCount ?? 0;
  const blockedIds = [...blocked].sort().join(',');
  const needsCount = total > 0 && blockedIds !== '';
  const key = `${groupId}/${checkIn.id}/${total}/${blockedIds}`;
  const [, setCounted] = useState<string | null>(null);
  useEffect(() => {
    if (!needsCount || blockedComments.has(key)) return;
    let live = true;
    countCommentsBy(db, groupId, checkIn.id, blockedIds.split(','))
      .then((n) => {
        blockedComments.set(key, n);
        if (live) setCounted(key);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [db, groupId, checkIn.id, key, needsCount, blockedIds]);
  const hidden = needsCount ? blockedComments.get(key) : 0;
  const comments = hidden === undefined ? null : Math.max(0, total - hidden);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/group/${groupId}/checkin/${checkIn.id}`)}
      style={[styles.row, { marginTop: space.md, gap: 6 }]}
    >
      <Icon name="bubble.left" size={16} color="textSecondary" />
      <T variant="caption" color="textSecondary">
        {comments === null ? 'Comments' : comments === 0 ? 'Comment' : comments === 1 ? '1 comment' : `${comments} comments`}
      </T>
    </Pressable>
  );
}

function FlatFrame({ children }: { children: React.ReactNode }) {
  return <View style={{ paddingVertical: space.lg, borderTopWidth: 1, borderTopColor: palette.border }}>{children}</View>;
}

