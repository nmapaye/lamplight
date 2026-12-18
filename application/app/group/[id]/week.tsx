import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { act, messageFor } from '../../../src/act.ts';
import { watchDays, type ReadersByDay } from '../../../src/backend/days.ts';
import { MAX_WEEKLY_STAKE_LENGTH, saveReadingGoal, watchReadingGoal, type MyGroup, type ReadingGoal } from '../../../src/backend/groups.ts';
import { groupWeekPopulation } from '../../../src/domain/completion.ts';
import { addDays, parseDayKey, weekOf } from '../../../src/domain/dates.ts';
import { canManage, weekTally } from '../../../src/domain/groups.ts';
import { useGroupToday, useReady } from '../../../src/session.tsx';
import { space } from '../../../src/theme.ts';
import { Button, Card, Field, Screen, T, styles } from '../../../src/ui.tsx';

/** The most people listed by name; the rest are counted. */
const LISTED = 50;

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

function Recap({ group, start, current }: { group: MyGroup; start: string; current: boolean }) {
  const { db, me, nameOf, loadProfiles, memberCounts } = useReady();
  const [days, setDays] = useState<ReadersByDay>();
  const [goal, setGoal] = useState<ReadingGoal | null>();
  const [error, setError] = useState<string>();
  const end = addDays(start, 6);
  const { periods } = useGroupToday(group.id);
  const admin = canManage({ me, ownerId: group.ownerId, role: group.myRole });

  useEffect(() => {
    const onError = (failure: Error) => setError(messageFor(failure));
    const stopDays = watchDays(db, group.id, start, setDays, onError, end);
    const stopGoal = watchReadingGoal(db, group.id, start, setGoal, onError);
    return () => { stopDays(); stopGoal(); };
  }, [db, group.id, start, end]);

  const week = weekOf(start);
  const tally = days ? weekTally(days, week) : [];
  const listed = tally.slice(0, LISTED);
  const listedKey = listed.map((t) => t.uid).join(',');
  useEffect(() => {
    if (listedKey) loadProfiles(listedKey.split(','));
  }, [listedKey, loadProfiles]);

  if (error) return <T color="textSecondary">{error}</T>;
  if (!days || goal === undefined) return <T color="textSecondary">Loading recap…</T>;

  const members = periods ? groupWeekPopulation(periods, start, end, tally.map(({ uid }) => uid)) : memberCounts[group.id] ?? null;
  const reached = goal ? tally.filter((t) => t.days >= goal.days).length : 0;
  const summary = [
    members === null
      ? `${tally.length} read at least once`
      : `${tally.length} of ${members} read at least once`,
    ...(goal ? [`${reached} reached the goal`] : []),
  ].join(' · ');
  const progress = listed.map(({ uid, days: count }) => {
    const target = goal ? ` of ${goal.days}` : '';
    const status = goal && count >= goal.days ? ' · Goal reached' : goal && !current ? ' · Goal missed' : '';
    return { uid, name: nameOf(uid), detail: `${count}${target} ${count === 1 && !target ? 'day' : 'days'}${status}` };
  });
  const dates = `${parseDayKey(start).toLocaleDateString(undefined, { dateStyle: 'medium' })} – ${parseDayKey(end).toLocaleDateString(undefined, { dateStyle: 'medium' })}`;
  const shareRecap = () => Share.share({
    message: [
      `${group.name} · Weekly reading recap`,
      dates,
      summary,
      ...(goal?.stake ? [`Friendly stake: ${goal.stake}`] : []),
      ...progress.map(({ name, detail }) => `${name} — ${detail}`),
      ...(tally.length > listed.length ? [`And ${tally.length - listed.length} more`] : []),
    ].join('\n'),
  });

  return (
    <>
      <Card>
        <T variant="heading">{dates}</T>
        {goal ? <T color="textSecondary">{`Goal: ${goal.days} ${goal.days === 1 ? 'day' : 'days'} per person`}</T> : null}
        {goal?.stake ? <T color="textSecondary">{`Friendly stake: ${goal.stake}`}</T> : null}
        <T color="textSecondary" style={{ marginTop: space.xs }}>{summary}</T>
        {progress.map(({ uid, name, detail }) => (
          <View key={uid} style={[styles.row, { gap: space.md, justifyContent: 'space-between', marginTop: space.sm }]}>
            <T variant="bodyStrong" style={{ flex: 1 }}>{uid === me ? 'You' : name}</T>
            <T color="textSecondary">{detail}</T>
          </View>
        ))}
        {tally.length > listed.length ? (
          <T color="textSecondary" style={{ marginTop: space.sm }}>And {tally.length - listed.length} more</T>
        ) : null}
        <Button label="Share recap" kind="secondary" onPress={() => { void act(shareRecap); }} style={{ marginTop: space.md }} />
      </Card>
      {current && admin ? (
        <GoalForm key={JSON.stringify(goal)} value={goal} save={(value) => saveReadingGoal(db, group.id, start, value)} />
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
