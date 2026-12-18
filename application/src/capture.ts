// Logging a quiet time: the camera button opens the in-app camera, whose photos go on to the Log
// screen. If the day already has an entry, the camera asks first whether to add to it or replace it.
import { router } from 'expo-router';
import type { CheckIn } from './backend/types.ts';
import type { DayKey } from './domain/dates.ts';

/** What the Log screen starts from. */
export type LogDraft = {
  day: DayKey;
  /** new: no QT that day yet. add: the new photos join that day's. replace: they take the place of that day's. */
  mode: 'new' | 'add' | 'replace';
  /** That day's QT when the camera closed, for its passages, note and photos. */
  existing: CheckIn | null;
  /** The photos just taken, in order. */
  photos: string[];
};

// Photos are too large for route params, so the draft waits here for the screen to read it.
let draft: LogDraft | null = null;

/** The draft the Log screen opens with, or null when it was opened some other way. */
export function logDraft(): LogDraft | null {
  return draft;
}

/** Hands `next` to the Log screen and opens it in the camera's place. */
export function openLog(next: LogDraft) {
  draft = next;
  router.replace('/log-qt');
}

/** The camera button: opens the in-app camera straight away. */
export function useLogQt(): () => void {
  return () => router.push('/camera');
}

// "+" on the Log screen waits here for the camera's next photos.
let pending: ((photos: string[]) => void) | null = null;

/** Opens the camera for more photos, up to `room`. Resolves with them, or none when it closes without. */
export function takeMorePhotos(room: number): Promise<string[]> {
  pending?.([]);
  return new Promise((resolve) => {
    pending = resolve;
    router.push({ pathname: '/camera', params: { more: String(room) } });
  });
}

/** Hands the camera's photos (or none) to the Log screen that asked for them. */
export function deliverPhotos(photos: string[]) {
  const resolve = pending;
  pending = null;
  resolve?.(photos);
}
