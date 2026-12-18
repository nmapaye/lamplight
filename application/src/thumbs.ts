// Small copies of quiet-time photos for rings and lists, about twice the size they show at. Each
// is made once, from your original on this phone or the photo on the server, then kept on disk
// (thumbFiles.ts). Full photos load only where an entry is opened.
import { useEffect, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { Firestore } from 'firebase/firestore';
import { checkInRef, getCheckInPhoto, photosShared } from './backend/checkins.ts';
import { LIMITS, type CheckIn } from './backend/types.ts';
import type { DayKey } from './domain/dates.ts';
import { dataUri, phonePhotos, usePhonePhotos } from './phonePhotos.ts';
import { myThumb, setThumb, sharedThumb, thumbAt } from './thumbFiles.ts';

/** Widths in pixels: a ring's photo, and a list's by how many sit side by side. */
export const RING_WIDTH = 96;
export const listWidth = (count: number): number => (count <= 1 ? 720 : count === 2 ? 380 : 260);

/** A photo small copies are made from. */
type Source =
  | { kind: 'mine'; uid: string; day: DayKey; uri: string }
  | { kind: 'server'; db: Firestore; checkIn: CheckIn; slot: number; key: string; expires: number };

const DAY_MS = 86_400_000;
/** Remembered for a photo that's gone from the server, so it isn't asked for again. */
const GONE = '';

const addressOf = (s: Source, width: number): string =>
  s.kind === 'mine' ? myThumb(s.uid, s.day, s.uri, width) : sharedThumb({ uid: s.checkIn.uid, day: s.checkIn.day, key: s.key, expires: s.expires }, width);

function serverSources(db: Firestore, c: CheckIn, count: number): Source[] {
  const posted = c.photosPostedAt?.toMillis() ?? 0;
  return Array.from({ length: Math.min(count, c.photoCount, LIMITS.photos) }, (_, slot) => ({
    kind: 'server', db, checkIn: c, slot, key: `${checkInRef(db, c).path}@${posted}/${c.photoCount}/${slot}`, expires: posted + LIMITS.photoDays * DAY_MS,
  }));
}

/** Your originals are used when they're all here, or once the server no longer has the photos. */
const usesPhone = (c: CheckIn, onPhone: number) => onPhone > 0 && (onPhone === c.photoCount || !photosShared(c));

// Full photos read from the server lately, as image addresses, so opening an entry just seen in a
// list doesn't read them again.
const full = new Map<string, Promise<string | null>>();
const FULL_KEPT = 48;

function loadFull(s: Extract<Source, { kind: 'server' }>): Promise<string | null> {
  const before = full.get(s.key);
  if (before) return before;
  const reading = getCheckInPhoto(s.db, s.checkIn, s.slot).then((photo) => (photo ? dataUri(photo) : null));
  full.set(s.key, reading);
  reading.catch(() => full.delete(s.key));
  if (full.size > FULL_KEPT) full.delete(full.keys().next().value!);
  return reading;
}

/** The small copy if it's ready, GONE if the photo is, or null until it's made. */
const ready = (s: Source, width: number): string | null => thumbAt(addressOf(s, width));

async function make(s: Source, width: number): Promise<void> {
  if (ready(s, width) !== null) return;
  const address = addressOf(s, width);
  let from = s.kind === 'mine' ? s.uri : await loadFull(s);
  if (!from) {
    setThumb(address, GONE);
    return;
  }
  const original = from;
  let temporary: File | null = null;
  try {
    if (from.startsWith('data:')) {
      temporary = new File(Paths.cache, `thumb-${Date.now()}-${Math.round(Math.random() * 1e9)}.jpg`);
      temporary.create({ overwrite: true });
      await temporary.write(from.slice(from.indexOf(',') + 1), { encoding: 'base64' });
      from = temporary.uri;
    }
    const image = await ImageManipulator.manipulate(from).resize({ width }).renderAsync();
    // Taken back or replaced meanwhile: its copies were just deleted, so don't leave a new one.
    if (s.kind === 'mine' && !new File(s.uri).exists) return;
    const out = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    const file = new File(address);
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    const made = new File(out.uri);
    if (file.exists) file.delete();
    await made.move(file);
    setThumb(address, address);
  } catch {
    // A phone that can't make or store it shows the photo itself.
    setThumb(address, original);
  } finally {
    if (temporary?.exists) temporary.delete();
  }
}

// Two at a time, what's on screen before what's made ahead.
const queue: { run: () => Promise<void>; id: string }[] = [];
const waiting = new Map<string, Promise<void>>();
let busy = 0;
const AT_ONCE = 2;

function next() {
  while (busy < AT_ONCE && queue.length > 0) {
    busy += 1;
    void queue.shift()!.run().finally(() => {
      busy -= 1;
      next();
    });
  }
}

function request(s: Source, width: number, ahead: boolean): Promise<void> {
  const id = addressOf(s, width);
  const before = waiting.get(id);
  if (before) {
    const at = ahead ? -1 : queue.findIndex((job) => job.id === id);
    if (at > 0) queue.unshift(...queue.splice(at, 1));
    return before;
  }
  const done = new Promise<void>((resolve) => {
    const job = { id, run: () => make(s, width).catch(() => undefined).finally(() => { waiting.delete(id); resolve(); }) };
    if (ahead) queue.push(job);
    else queue.unshift(job);
  });
  waiting.set(id, done);
  next();
  return done;
}

/** Makes your ring photos ahead of time, for days about to be shown. */
export function warmRingPhotos(db: Firestore, checkIns: readonly CheckIn[]): void {
  for (const c of checkIns) {
    if (c.photoCount === 0) continue;
    const originals = phonePhotos(c.uid, c.day);
    const [first] = usesPhone(c, originals.length)
      ? [{ kind: 'mine' as const, uid: c.uid, day: c.day, uri: originals[0] }]
      : photosShared(c) ? serverSources(db, c, 1) : [];
    if (first && ready(first, RING_WIDTH) === null) void request(first, RING_WIDTH, true);
  }
}

/**
 * Small copies of a check-in's first `count` photos, in order. Each is null until it's ready;
 * `wanted` turns on once they're about to be seen. With `withFull`, also the full photos, which
 * load only then. Null when the check-in has no photos to show.
 */
export function usePhotos(db: Firestore | null, checkIn: CheckIn | null, options: { count?: number; width: number; mine: boolean; wanted: boolean; withFull?: boolean }): { small: (string | null)[]; full: (string | null)[] } | null {
  const { count = LIMITS.photos, width, mine, wanted, withFull = false } = options;
  const c = checkIn && checkIn.photoCount > 0 ? checkIn : null;
  const originals = usePhonePhotos(c?.uid ?? '', c?.day ?? '', !!c && mine);
  const sources: Source[] = !c || !db ? []
    : mine && usesPhone(c, originals.length) ? originals.slice(0, count).map((uri) => ({ kind: 'mine', uid: c.uid, day: c.day, uri }))
      : photosShared(c) ? serverSources(db, c, count) : [];
  const key = sources.map((s) => addressOf(s, width)).join('|');
  const [, redraw] = useState(0);
  const small = sources.map((s) => ready(s, width));
  const missing = small.includes(null);
  const [opened, setOpened] = useState<{ key: string; uris: (string | null)[] } | null>(null);

  useEffect(() => {
    if (!key || !wanted || !missing) return;
    let live = true;
    sources.forEach((s) => void request(s, width, false).then(() => {
      if (live) redraw((n) => n + 1);
    }));
    return () => {
      live = false;
    };
    // `key` stands for the sources.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, wanted, missing]);

  useEffect(() => {
    if (!key || !wanted || !withFull) return;
    let live = true;
    Promise.all(sources.map((s) => (s.kind === 'mine' ? s.uri : loadFull(s).catch(() => null)))).then((uris) => {
      if (live) setOpened({ key, uris });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, wanted, withFull]);

  if (sources.length === 0) return null;
  const kept = small.map((uri, i) => ({ uri, full: opened?.key === key ? opened.uris[i] : null })).filter((p) => p.uri !== GONE);
  return { small: kept.map((p) => p.uri), full: kept.map((p) => p.full) };
}
