import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { messageFor } from '../src/act.ts';
import { checkInHistory, type HistoryCursor } from '../src/backend/checkins.ts';
import type { CheckIn } from '../src/backend/types.ts';
import { CheckInCard } from '../src/components.tsx';
import { isDayKey, parseDayKey } from '../src/domain/dates.ts';
import { formatPassages } from '../src/domain/passages.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { CheckInPhotos } from '../src/CheckInPhotos.tsx';
import { reportScroll } from '../src/onScreen.ts';
import { Button, Card, T } from '../src/ui.tsx';

function HistoryList({ groupId }: { groupId?: string }) {
  const { db, me, today, blocked, nameOf, loadProfiles } = useReady();
  const [items, setItems] = useState<CheckIn[]>([]);
  const [next, setNext] = useState<HistoryCursor | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string>();
  const [retryCursor, setRetryCursor] = useState<HistoryCursor | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async (cursor: HistoryCursor | null) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setRefreshing(cursor === null);
    setError(undefined);
    try {
      const page = await checkInHistory(db, me, groupId, cursor);
      if (groupId) loadProfiles([...new Set(page.items.map((item) => item.uid))]);
      setItems((previous) => cursor ? [...previous, ...page.items] : page.items);
      setNext(page.next);
      setLoaded(true);
    } catch (failure) {
      setError(messageFor(failure));
      setRetryCursor(cursor);
    } finally {
      inFlight.current = false;
      setBusy(false);
      setRefreshing(false);
    }
  }, [db, me, groupId, loadProfiles]);

  useEffect(() => {
    let active = true;
    checkInHistory(db, me, groupId, null).then((page) => {
      if (!active) return;
      if (groupId) loadProfiles([...new Set(page.items.map((item) => item.uid))]);
      setItems(page.items);
      setNext(page.next);
      setLoaded(true);
    }, (failure) => {
      if (active) setError(messageFor(failure));
    });
    return () => { active = false; };
  }, [db, me, groupId, loadProfiles]);

  return (
    <FlatList
      data={items.filter((item) => !blocked.has(item.uid))}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xl }}
      // Starts below the see-through header, as Screen does.
      contentInsetAdjustmentBehavior="automatic"
      // Photos load as they scroll into view.
      onScroll={reportScroll}
      scrollEventThrottle={100}
      onRefresh={loaded ? () => void load(null) : undefined}
      refreshing={refreshing}
      ListEmptyComponent={error ? undefined : <T color="textSecondary">{loaded ? 'No quiet times yet.' : 'Loading history…'}</T>}
      renderItem={({ item }) => (
        <View>
          <T variant="caption" color="textSecondary" style={{ marginTop: space.md }}>
            {isDayKey(item.day) ? parseDayKey(item.day).toLocaleDateString(undefined, { dateStyle: 'long' }) : item.day}
          </T>
          {groupId ? (
            <CheckInCard db={db} checkIn={item} groupId={groupId} me={me} today={today} nameOf={nameOf} />
          ) : (
            <Card>
              <CheckInPhotos checkIn={item} />
              {item.passages.length ? <T variant="heading" style={{ marginTop: space.sm }}>{formatPassages(item.passages)}</T> : null}
              {item.note ? <T>{item.note}</T> : null}
            </Card>
          )}
        </View>
      )}
      ListFooterComponent={next || error ? (
        <View style={{ marginTop: space.md }}>
          {error ? <T color="textSecondary">{error}</T> : null}
          <Button label={error ? 'Try again' : 'Load older'} kind="secondary" busy={busy} onPress={() => void load(error ? retryCursor : next)} />
        </View>
      ) : undefined}
    />
  );
}

export default function HistoryScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const { groups, me } = useReady();
  const group = groups.find((item) => item.id === groupId);
  return (
    <>
      <Stack.Screen options={{ title: group ? `${group.name} history` : 'Reading history' }} />
      {groupId && !group ? (
        <T color="textSecondary" style={{ padding: space.lg }}>This group is unavailable.</T>
      ) : (
        <HistoryList key={groupId ?? me} groupId={groupId} />
      )}
    </>
  );
}
