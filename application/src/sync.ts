// Keeps the widget and the daily reminders in step with what the app knows.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { ExtensionStorage } from '@bacons/apple-targets';
import { buildWidgetSnapshot, type WidgetSnapshot } from './domain/widget.ts';
import { formatPassage } from './domain/passages.ts';
import { loadReminderPrefs, scheduleReminders } from './notifications.ts';
import { useSession } from './session.tsx';

export const APP_GROUP = 'group.com.nmapaye.lamplight';
const storage = new ExtensionStorage(APP_GROUP);

export function writeWidget(snapshot: WidgetSnapshot | null) {
  try {
    if (snapshot) storage.set('today', JSON.stringify(snapshot));
    else storage.remove('today');
    ExtensionStorage.reloadWidget();
  } catch {
    // The widget keeps its last picture until the next write.
  }
}

/** Mounted once, inside the signed-in app. */
export function useBackgroundSync() {
  const { status, profile, me, today, groups, groupToday, myCheckIns, todayCheckIn, nameOf } = useSession();

  const widgetKey = JSON.stringify([
    today,
    profile?.name,
    profile?.streak,
    Boolean(todayCheckIn),
    groups.map((g) => [g.name, g.memberIds, g.streak]),
    Object.entries(groupToday).map(([k, v]) => [k, v.map((c) => c.uid)]),
  ]);

  useEffect(() => {
    if (status !== 'ready' || !profile) {
      if (status === 'signedOut') writeWidget(null);
      return;
    }
    const names: Record<string, string> = {};
    groups.forEach((g) => g.memberIds.forEach((u) => (names[u] = nameOf(u))));
    writeWidget(
      buildWidgetSnapshot({
        today,
        me: { uid: me, name: profile.name, streak: profile.streak },
        checkedIn: Boolean(todayCheckIn),
        names,
        groups: groups.map((g) => ({
          name: g.name,
          memberIds: g.memberIds,
          streak: g.streak,
          todayReaders: (groupToday[g.id] ?? []).map((c) => ({
            uid: c.uid,
            at: c.createdAt?.toMillis() ?? 0,
            passage: c.passage ? formatPassage(c.passage) : null,
          })),
        })),
      }),
    );
    // widgetKey stands for everything read above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgetKey, status]);

  const reminderKey = JSON.stringify([today, myCheckIns.map((c) => c.day), groups.map((g) => g.name)]);
  useEffect(() => {
    if (status !== 'ready') return;
    let live = true;
    const run = async () => {
      const prefs = await loadReminderPrefs();
      if (!live) return;
      await scheduleReminders({
        prefs,
        today,
        checkedInDays: new Set(myCheckIns.map((c) => c.day)),
        groupNames: groups.map((g) => g.name),
      });
    };
    run().catch(() => undefined);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run().catch(() => undefined));
    return () => {
      live = false;
      sub.remove();
    };
    // reminderKey stands for everything read above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderKey, status]);
}
