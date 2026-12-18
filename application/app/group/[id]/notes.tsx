// A group's notes: this week's passage at the top, then what members wrote with their quiet times.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { act } from '../../../src/act.ts';
import { watchGroupFeed } from '../../../src/backend/checkins.ts';
import { setWeekPassage } from '../../../src/backend/groups.ts';
import type { CheckIn } from '../../../src/backend/types.ts';
import { useOpenReading } from '../../../src/components.tsx';
import { addDays, relativeDay, weekOf } from '../../../src/domain/dates.ts';
import { canManage } from '../../../src/domain/groups.ts';
import { formatPassage, formatPassages } from '../../../src/domain/passages.ts';
import { PassagePicker } from '../../../src/PassagePicker.tsx';
import { useSafety } from '../../../src/safety.tsx';
import { useReady } from '../../../src/session.tsx';
import { palette, space } from '../../../src/theme.ts';
import { Avatar, Button, Card, IconButton, Screen, T, styles } from '../../../src/ui.tsx';

/** One member's note: who, which day, the passage, and what they wrote. `onMore` reports or blocks. */
function NoteCard({ note, onMore }: { note: CheckIn; onMore?: () => void }) {
  const { me, today, nameOf, photoOf } = useReady();
  return (
    <Card>
      <View style={[styles.row, { gap: space.md }]}>
        <Avatar name={nameOf(note.uid)} size={36} photo={photoOf(note.uid)} />
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong" numberOfLines={1}>{note.uid === me ? 'You' : nameOf(note.uid)}</T>
          <T variant="caption" color="textSecondary">{relativeDay(note.day, today)}</T>
        </View>
        {onMore && note.uid !== me ? <IconButton icon="ellipsis" label="Report or block" color="textSecondary" onPress={onMore} /> : null}
      </View>
      {note.passages.length ? <T variant="heading" style={{ marginTop: space.md }}>{formatPassages(note.passages)}</T> : null}
      <T style={{ marginTop: space.sm }}>{note.note}</T>
    </Card>
  );
}

export default function GroupNotes() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, today, blocked } = useReady();
  const safety = useSafety();
  const openReading = useOpenReading();
  const group = groups.find((g) => g.id === id);
  const [feed, setFeed] = useState<CheckIn[]>([]);
  const [picking, setPicking] = useState(false);
  const weekStart = weekOf(today)[0];

  useEffect(() => {
    if (!id) return;
    return watchGroupFeed(db, id, (items) => setFeed(items));
  }, [db, id]);

  if (!group) return <Screen padTop={false}><T color="textSecondary">You’re no longer in this group.</T></Screen>;
  const admin = canManage({ me, ownerId: group.ownerId, role: group.myRole });
  const weekPassage = group.weekPassage;
  const passage = weekPassage && (weekPassage.week === weekStart || weekPassage.week === addDays(weekStart, 1)) ? weekPassage.passage : null;
  const notes = feed.filter((c) => c.note && !blocked.has(c.uid));

  return (
    <Screen padTop={false}>
      {safety.sheet}
      <Stack.Screen options={{ headerRight: () => <IconButton icon="plus" label="Add a note" onPress={() => router.push('/check-in')} /> }} />

      <Card style={{ borderColor: palette.accent, borderWidth: 1.5 }}>
        <T variant="label">This week’s passage</T>
        {passage ? (
          <>
            <T variant="title" style={{ marginTop: space.xs }}>{formatPassage(passage)}</T>
            <View style={[styles.row, { gap: space.sm, marginTop: space.md }]}>
              <Button label="Read" icon="book" onPress={() => openReading(passage)} style={{ flex: 1 }} />
              {admin ? <Button label="Change" kind="secondary" onPress={() => setPicking(true)} style={{ flex: 1 }} /> : null}
            </View>
          </>
        ) : admin ? (
          <Button label="Choose a passage" icon="book" kind="secondary" onPress={() => setPicking(true)} style={{ marginTop: space.md }} />
        ) : (
          <T color="textSecondary" style={{ marginTop: space.xs }}>None chosen yet. An admin picks one for the week.</T>
        )}
      </Card>

      {notes.length === 0 ? (
        <T color="textSecondary" align="center" style={{ marginTop: space.xl }}>Notes from members’ quiet times show here.</T>
      ) : (
        notes.map((n) => (
          <NoteCard
            key={n.id}
            note={n}
            onMore={() => safety.menu({ kind: 'checkin', about: n.uid, path: `groups/${group.id}/checkins/${n.id}`, text: n.note })}
          />
        ))
      )}

      <PassagePicker
        visible={picking}
        suggested={passage}
        onPick={(p) => {
          setPicking(false);
          act(() => setWeekPassage(db, group.id, weekStart, p));
        }}
        onClose={() => setPicking(false)}
      />
    </Screen>
  );
}
