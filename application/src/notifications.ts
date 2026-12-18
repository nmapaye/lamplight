// The daily reminder: a local notification at the time the person picks, for each of the
// next two weeks. Days already checked in are skipped, so a reminder only comes on a day
// with reading still to do. Everything runs on the phone; no push server is involved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { parseDayKey } from './domain/dates.ts';
import { DEFAULT_REMINDER, RECAP_TIME, parseTime, reminderDays, weeklyRecap, type ReminderPrefs } from './domain/reminders.ts';
import type { DayKey } from './domain/dates.ts';

const PREFS_KEY = 'lamplight.reminder';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function loadReminderPrefs(): Promise<ReminderPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_REMINDER;
    const parsed = JSON.parse(raw) as Partial<ReminderPrefs>;
    return {
      enabled: Boolean(parsed.enabled),
      time: typeof parsed.time === 'string' ? parsed.time : DEFAULT_REMINDER.time,
    };
  } catch {
    return DEFAULT_REMINDER;
  }
}

export async function saveReminderPrefs(prefs: ReminderPrefs): Promise<void> {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

/** Asks iOS for permission. Returns true when notifications can be shown. */
export async function requestPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
  return next.granted;
}

function reminderBody(groupNames: readonly string[]): string {
  if (groupNames.length === 0) return 'Open Wellspring and check in when you finish today’s reading.';
  if (groupNames.length === 1) return `${groupNames[0]} is reading today. Check in when you finish.`;
  return `Your groups are reading today. Check in when you finish.`;
}

/** Replaces every scheduled reminder with a fresh set for the next two weeks. */
export async function scheduleReminders(input: {
  prefs: ReminderPrefs;
  today: DayKey;
  checkedInDays: ReadonlySet<DayKey>;
  groupNames: readonly string[];
}): Promise<number> {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of pending) {
    if (n.identifier.startsWith('reminder-')) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  if (!input.prefs.enabled) return 0;
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return 0;
  const now = new Date();
  const days = reminderDays({
    today: input.today,
    nowMinutes: now.getHours() * 60 + now.getMinutes(),
    time: input.prefs.time,
    checkedInDays: input.checkedInDays,
  });
  const { hour, minute } = parseTime(input.prefs.time);
  const body = reminderBody(input.groupNames);
  for (const day of days) {
    const date = parseDayKey(day);
    date.setHours(hour, minute, 0, 0);
    if (date.getTime() <= now.getTime()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `reminder-${day}`,
      content: { title: 'Time to read', body, data: { url: 'lamplight://check-in' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
    });
  }
  return days.length;
}

const RECAP_ID = 'weekly-recap';

/** Cancels every reminder and recap queued on this phone, as when you sign out. */
export async function cancelAllNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
}

/** Schedules Sunday evening's recap of the week, replacing the one already queued. */
export async function scheduleWeeklyRecap(input: { enabled: boolean; today: DayKey; days: readonly DayKey[] }): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(RECAP_ID).catch(() => undefined);
  if (!input.enabled) return;
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return;
  const now = new Date();
  const recap = weeklyRecap(input.today, now.getHours() * 60 + now.getMinutes(), input.days);
  const { hour, minute } = parseTime(RECAP_TIME);
  const date = parseDayKey(recap.day);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= now.getTime()) return;
  await Notifications.scheduleNotificationAsync({
    identifier: RECAP_ID,
    content: { title: 'Your week in Wellspring', body: recap.body, data: { url: 'lamplight://' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
  });
}
