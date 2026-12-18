// Usernames: a unique @handle you choose, apart from the name your groups see.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

/** Trims, drops a leading @ and lower-cases, so " @Priya.R " reads as "priya.r". */
export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase();
}

/** Why `name` (already normalized) can't be a username, or null when it can. */
export function usernameProblem(name: string): string | null {
  if (name.length < USERNAME_MIN) return `Use at least ${USERNAME_MIN} characters.`;
  if (name.length > USERNAME_MAX) return `Use at most ${USERNAME_MAX} characters.`;
  if (!/^[a-z0-9_.]+$/.test(name)) return 'Use only letters, numbers, underscores and periods.';
  if (name.startsWith('.') || name.endsWith('.') || name.includes('..')) return 'A period goes between other characters, one at a time.';
  return null;
}

/**
 * A username made from a name, as a starting point: "Mary Ann" becomes "mary.ann" and "Émile"
 * becomes "emile". It can still be too short or taken.
 */
export function suggestUsername(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9_.]/g, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, USERNAME_MAX)
    .replace(/^\.+|\.+$/g, '');
}

export function isValidUsername(name: string): boolean {
  return usernameProblem(name) === null;
}
