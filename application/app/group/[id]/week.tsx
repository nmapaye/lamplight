import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { act, messageFor } from '../../../src/act.ts';
import { watchGroupWeek } from '../../../src/backend/checkins.ts';
import { MAX_WEEKLY_STAKE_LENGTH, saveReadingGoal, watchReadingGoal, type ReadingGoal } from '../../../src/backend/groups.ts';
import type { CheckIn, Group } from '../../../src/backend/types.ts';
import { addDays, parseDayKey, weekOf } from '../../../src/domain/dates.ts';
import { weekGrid } from '../../../src/domain/groups.ts';
import { useReady } from '../../../src/session.tsx';
import { space } from '../../../src/theme.ts';
import { Button, Card, Field, Screen, T, styles } from '../../../src/ui.tsx';

function GoalForm({ value, save }: { value: ReadingGoal | null; save: (goal: ReadingGoal) => Promise<void> }) {
  const [days, setDays] = useState(value ? String(value.days) : '');
  const [stake, setStake] = useState(value?.stake ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <Field label="Goal for each member (days per week)" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={1} />
      <Field label="Friendly stake (optional)" value={stake} onChangeText={setStake} maxLength={MAX_WEEKLY_STAKE_LENGTH} />
      <Button
        label="Save weekly goal"
        disabled={!/^[1-7]$/.test(days)}
        busy={busy}
        onPress={() => { void act(() => save({ days: Number(days), stake }), setBusy); }}
      />
    </Card>
  );
}

function Recap({ group, start, current }: { group: Group; start: string; current: boolean }) {
  const { db, me, nameOf, loadProfiles } = useReady();
  const [items, setItems] = useState<CheckIn[]>();
  const [goal, setGoal] = useState<ReadingGoal | null>();
  const [error, setError] = useState<string>();
  const end = addDays(start, 6);

  useEffect(() => {
    const onError = (failure: Error) => setError(messageFor(failure));
    const stopItems = watchGroupWeek(db, group.id, start, end, setItems, onError);
    const stopGoal = watchReadingGoal(db, group.id, start, setGoal, onError);
    return () => { stopItems(); stopGoal(); };
  }, [db, group.id, start, end]);

  useEffect(() => {
    loadProfiles(goal?.memberIds ?? group.memberIds);
    if (items) loadProfiles([...new Set(items.map((item) => item.uid))]);
  }, [goal, items, group.memberIds, loadProfiles]);

  if (error) return <T color="inkSoft">{error}</T>;
  if (!items || goal === undefined) return <T color="inkSoft">Loading recap…</T>;
  const members = current
    ? group.memberIds
    : [...new Set([...(goal?.memberIds ?? []), ...items.map((item) => item.uid)])];
  const progress = weekGrid(members, items, weekOf(start)).map(({ uid, days }) => {
    const completed = days.filter(Boolean).length;
    const target = goal ? ` of ${goal.days}` : '';
    const status = goal && completed >= goal.days ? ' · Goal reached' : goal && !current ? ' · Goal missed' : '';
    return { uid, name: nameOf(uid), detail: `${completed}${target} ${completed === 1 && !target ? 'day' : 'days'}${status}` };
  });
  const dates = `${parseDayKey(start).toLocaleDateString(undefined, { dateStyle: 'medium' })} – ${parseDayKey(end).toLocaleDateString(undefined, { dateStyle: 'medium' })}`;
  const shareRecap = () => Share.share({
    message: [
      `${group.name} · Weekly reading recap`,
      dates,
      ...(goal?.stake ? [`Friendly stake: ${goal.stake}`] : []),
      ...progress.map(({ name, detail }) => `${name} — ${detail}`),
    ].join('\n'),
  });

  return (
    <>
      <Card>
        <T variant="heading">{dates}</T>
        {goal ? <T color="inkSoft">{`Goal: ${goal.days} ${goal.days === 1 ? 'day' : 'days'} per person`}</T> : null}
        {goal?.stake ? <T color="inkSoft">{`Friendly stake: ${goal.stake}`}</T> : null}
        {progress.map(({ uid, name, detail }) => (
          <View key={uid} style={[styles.row, { gap: space.md, justifyContent: 'space-between', marginTop: space.sm }]}>
            <T variant="bodyStrong" style={{ flex: 1 }}>{uid === me ? 'You' : name}</T>
            <T color="inkSoft">{detail}</T>
          </View>
        ))}
        <Button label="Share recap" kind="secondary" onPress={() => { void act(shareRecap); }} style={{ marginTop: space.md }} />
      </Card>
      {current && group.ownerId === me ? (
        <GoalForm key={JSON.stringify(goal)} value={goal} save={(value) => saveReadingGoal(db, group, start, value)} />
      ) : null}
    </>
  );
}

export default function GroupWeekScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { groups, today } = useReady();
  const group = groups.find((entry) => entry.id === id);
  const [offset, setOffset] = useState(0);
  const start = addDays(weekOf(today)[0], offset * 7);
  if (!group) return <Screen padTop={false}><T>This group is unavailable.</T></Screen>;

  return (
    <Screen padTop={false}>
      <View style={[styles.row, { gap: space.sm, justifyContent: 'space-between' }]}>
        <Button label="Previous week" kind="quiet" onPress={() => setOffset((week) => week - 1)} />
        <Button label="Next week" kind="quiet" disabled={offset === 0} onPress={() => setOffset((week) => Math.min(0, week + 1))} />
      </View>
      <Recap key={`${group.id}/${start}`} group={group} start={start} current={offset === 0} />
    </Screen>
  );
}
