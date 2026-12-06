import { addDays, type DayKey } from './dates.ts';

export type ReminderPrefs = { enabled: boolean; time: string };

export const DEFAULT_REMINDER: ReminderPrefs = { enabled: false, time: '08:00' };

/** How many days ahead reminders are queued. iOS keeps up to 64 pending local notifications. */
export const REMINDER_HORIZON = 14;

export function parseTime(time: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  const hour = match ? Number(match[1]) : 8;
  const minute = match ? Number(match[2]) : 0;
  return { hour: Math.min(23, Math.max(0, hour)), minute: Math.min(59, Math.max(0, minute)) };
}

export function formatTime(time: string): string {
  const { hour, minute } = parseTime(time);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function timeFromDate(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * The days to remind on: the next REMINDER_HORIZON days from today, leaving out a day that is
 * already checked in, and today when its reminder time has passed.
 */
export function reminderDays(input: {
  today: DayKey;
  nowMinutes: number;
  time: string;
  checkedInDays: ReadonlySet<DayKey>;
}): DayKey[] {
  const { hour, minute } = parseTime(input.time);
  const at = hour * 60 + minute;
  const days: DayKey[] = [];
  for (let i = 0; i < REMINDER_HORIZON; i += 1) {
    const day = addDays(input.today, i);
    if (i === 0 && input.nowMinutes >= at) continue;
    if (input.checkedInDays.has(day)) continue;
    days.push(day);
  }
  return days;
}
