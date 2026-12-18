// Keeps the widget and the daily reminders in step with what the app knows.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { ExtensionStorage } from '@bacons/apple-targets';
import { buildWidgetSnapshot, type WidgetSnapshot } from './domain/widget.ts';
import { groupDayCompletion } from './domain/completion.ts';
import { formatPassages } from './domain/passages.ts';
import { cancelAllNotifications, loadReminderPrefs, scheduleReminders, scheduleWeeklyRecap } from './notifications.ts';
import { usePrefs } from './prefs.ts';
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
  const { status, profile, me, today, groups, groupDays, groupRecent, groupPeriods, groupStreaks, memberCounts, myCheckIns, todayCheckIn, nameOf } = useSession();
  const prefs = usePrefs();

  const rows = groups.map((g) => {
    const count = memberCounts[g.id] ?? null;
    const progress = groupDayCompletion(groupPeriods[g.id] ?? null, groupDays[g.id]?.[today] ?? [], today, me, count);
    return {
      name: g.name,
      memberCount: count === null ? null : progress.total,
      streak: groupStreaks[g.id] ?? 0,
      readers: progress.readers.length,
      recent: (groupRecent[g.id] ?? [])
        .filter((c) => c.day === today)
        .map((c) => ({
          uid: c.uid,
          name: nameOf(c.uid),
          at: c.createdAt?.toMillis() ?? 0,
          passage: c.passages.length ? formatPassages(c.passages) : null,
        })),
    };
  });
  const widgetKey = JSON.stringify([today, profile?.name, profile?.streak, Boolean(todayCheckIn), rows]);

  useEffect(() => {
    if (status !== 'ready' || !profile) {
      if (status === 'signedOut') {
        writeWidget(null);
        void cancelAllNotifications();
      }
      return;
    }
    writeWidget(
      buildWidgetSnapshot({
        today,
        me: { uid: me, name: profile.name, streak: profile.streak },
        checkedIn: Boolean(todayCheckIn),
        groups: rows,
      }),
    );
    // widgetKey stands for everything read above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgetKey, status]);

  const reminderKey = JSON.stringify([today, myCheckIns.map((c) => c.day), groups.map((g) => g.name), prefs.weeklyRecap]);
  useEffect(() => {
    if (status !== 'ready') return;
    let live = true;
    const run = async () => {
      const reminder = await loadReminderPrefs();
      if (!live) return;
      await scheduleReminders({
        prefs: reminder,
        today,
        checkedInDays: new Set(myCheckIns.map((c) => c.day)),
        groupNames: groups.map((g) => g.name),
      });
      await scheduleWeeklyRecap({ enabled: prefs.weeklyRecap, today, days: myCheckIns.map((c) => c.day) });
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
