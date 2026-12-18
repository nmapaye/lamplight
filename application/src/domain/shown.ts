// Rings, bars and rows animate once each time the app is opened, and again only when their value
// changes. What each last showed is kept here by id, outside the screens, so leaving a screen,
// or the screen being rebuilt, never plays anything again.

/** What a ring or bar shows: how full it is, and your dot where it has one. */
export type Shown = { value: number; mine: boolean | undefined };

/**
 * still: it already shows this. draw: it moves to the new value, from empty the first time.
 * `swell` is for a value that just reached full, not one that was full when it first showed.
 */
export type Move = { kind: 'still' } | { kind: 'draw'; first: boolean; dot: boolean; swell: boolean };

export function nextMove(before: Shown | undefined, now: Shown): Move {
  if (!before) return { kind: 'draw', first: true, dot: true, swell: false };
  if (before.value === now.value && before.mine === now.mine) return { kind: 'still' };
  return { kind: 'draw', first: false, dot: before.mine !== now.mine, swell: now.value === 1 && before.value < 1 };
}

const shown = new Map<string, Shown>();
const played = new Set<string>();

export function lastShown(id: string): Shown | undefined {
  return shown.get(id);
}

export function recordShown(id: string, now: Shown): void {
  shown.set(id, now);
}

/** Whether something without a value, such as a row sliding in, has played since the app opened. */
export function hasPlayed(id: string): boolean {
  return played.has(id);
}

export function recordPlayed(id: string): void {
  played.add(id);
}

/** On signing out: the next person's rings start fresh. */
export function forgetShown(): void {
  shown.clear();
  played.clear();
}
