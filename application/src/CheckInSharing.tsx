import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { act, confirm } from './act.ts';
import { applySharingChoices, loadSharing, pendingSharingChoices, type Sharing } from './backend/checkins.ts';
import { AppError } from './backend/types.ts';
import type { DayKey } from './domain/dates.ts';
import { useReady } from './session.tsx';
import { palette, space } from './theme.ts';
import { Button, Card, SectionTitle, T, styles } from './ui.tsx';

/** Both editors use a fresh audience for this account, day and group roster. */
export function useCheckInSharing(day: DayKey, busy: boolean) {
  const { db, me, groups } = useReady();
  const [attempt, retry] = useState(0);
  const scope = JSON.stringify([me, day]);
  const [choices, setChoices] = useState<{ scope: string; values: Map<string, boolean> } | null>(null);
  const roster = JSON.stringify(groups.map(g => g.id).sort());
  const key = JSON.stringify([me, day, roster, attempt]);
  const [result, setResult] = useState<{ key: string; selection: Sharing | null } | null>(null);
  useEffect(() => {
    let live = true;
    const ids: string[] = JSON.parse(roster);
    loadSharing(db, me, day, ids).then(
      selection => {
        if (!live) return;
        setChoices(last => last?.scope === scope
          ? { scope, values: pendingSharingChoices(selection, last.values) }
          : last);
        setResult({ key, selection });
      },
      () => {
        if (live) setResult({ key, selection: null });
      },
    );
    return () => { live = false; };
  }, [db, me, day, roster, key, scope]);
  const current = result?.key === key ? result : null;
  const loaded = current?.selection;
  const selection = loaded && choices?.scope === scope ? applySharingChoices(loaded, choices.values) : loaded;
  function toggle(id: string, on: boolean) {
    if (!loaded) return;
    setChoices(last => {
      const values = new Map(last?.scope === scope ? last.values : []).set(id, on);
      return { scope, values: pendingSharingChoices(loaded, values) };
    });
  }
  function submit(save: (value: Sharing) => Promise<readonly string[]>, setBusy: (busy: boolean) => void) {
    if (!selection || busy) return;
    const commit = () => {
      void act(async () => {
        try {
          const missed = await save(selection);
          saved(selection, missed);
        } catch (error) {
          if (error instanceof AppError && error.code === 'sharing-changed') {
            // An earlier switch-on must not republish a copy removed elsewhere.
            // Keep exclusions, but require fresh consent to share a missing copy.
            setChoices(last => last?.scope === scope
              ? { scope, values: new Map([...last.values].filter(([, on]) => !on)) }
              : last);
            retry(n => n + 1);
          }
          throw error;
        }
      }, setBusy);
    };
    const removed = selection.previous.filter(id => !selection.selected.includes(id));
    if (removed.length === 0) return commit();
    const names = groups.filter(g => removed.includes(g.id)).map(g => g.name).join(', ');
    confirm('Stop sharing with ' + names + '?',
      'Saving removes the group copies, including their photos, comments and reactions. Friends can still see your entry on your profile.',
      'Remove and save', commit);
  }
  // A partial save keeps the switches as requested and retries only with this audience.
  function saved(value: Sharing, missed: readonly string[]) {
    // Once shared, the server owns the switch state on a later roster refresh.
    setChoices(last => last?.scope === scope
      ? { scope, values: new Map([...last.values].filter(([id, on]) => !on || missed.includes(id))) }
      : last);
    setResult(state => {
      if (state?.key !== key) return state;
      const previous = value.selected.filter(id => !missed.includes(id) || value.previous.includes(id));
      return { key, selection: { ...value, previous } };
    });
  }
  const controls = (
    <>
      <SectionTitle>Share with</SectionTitle>
      <Card>
        <T variant="caption" color="iconInactive">Friends see every quiet time on your profile. Select a group to share a copy with its members.</T>
        {!current ? <T>Checking sharing…</T> : !selection ? (
          <>
            <T>Couldn’t check sharing. Connect to the internet and try again before saving.</T>
            <Button label="Retry sharing check" kind="quiet" onPress={() => retry(n => n + 1)} />
          </>
        ) : groups.map(g => selection.unavailable.includes(g.id) ? (
          <T key={g.id}>{g.name} is unavailable. Saving won’t change any copy there.</T>
        ) : (
          <View key={g.id} style={[styles.row, { justifyContent: 'space-between', paddingVertical: space.xs }]}>
            <T style={{ flex: 1 }} numberOfLines={1}>{g.name}</T>
            <Switch value={selection.selected.includes(g.id)} disabled={busy}
              onValueChange={on => toggle(g.id, on)} trackColor={{ true: palette.accent }}
              accessibilityLabel={'Share with ' + g.name} />
          </View>
        ))}
        {!!selection?.unavailable.length && (
          <Button label="Retry unavailable groups" kind="quiet" disabled={busy} onPress={() => retry(n => n + 1)} />
        )}
      </Card>
    </>
  );
  function resetDay() {
    setChoices(null);
    retry(n => n + 1);
  }
  return { controls, ready: !!selection, submit, resetDay };
}
