export type SearchablePerson = {
  uid: string;
  name: string;
  normalized: string;
  words: string[];
};

/** Normalizes a person name or search query for case- and accent-insensitive matching. */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** A hidden field must forget its query before people appear again. */
export function resolvePeopleSearch(input: string, ...lists: (readonly string[])[]) {
  const visible = lists.some((list) => list.length > 0);
  const query = visible ? input : '';
  return { visible, query, searching: normalizeSearchText(query).length > 0 };
}

/** Pre-normalizes and deterministically sorts `uids` once for fast on-device filtering. */
export function buildPeopleIndex(
  uids: readonly string[],
  nameOf: (uid: string) => string,
): SearchablePerson[] {
  return uids
    .map((uid) => {
      const name = nameOf(uid);
      const normalized = normalizeSearchText(name);
      return {
        uid,
        name,
        normalized,
        words: normalized ? normalized.split(/[\s-]+/).filter(Boolean) : [],
      };
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
        a.uid.localeCompare(b.uid),
    );
}

/**
 * Filters a prebuilt index by `query` in a single pass, ranking full-name prefixes ahead of
 * word-prefix matches and general substring matches.
 */
export function searchPeopleIndex(
  index: readonly SearchablePerson[],
  query: string,
): string[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return index.map((item) => item.uid);

  const tokens = normalizedQuery.split(' ');
  const prefix: string[] = [];
  const wordPrefix: string[] = [];
  const substring: string[] = [];

  for (const item of index) {
    if (!tokens.every((token) => item.normalized.includes(token))) continue;
    if (item.normalized.startsWith(normalizedQuery)) {
      prefix.push(item.uid);
    } else if (tokens.every((token) => item.words.some((word) => word.startsWith(token)))) {
      wordPrefix.push(item.uid);
    } else {
      substring.push(item.uid);
    }
  }

  return [...prefix, ...wordPrefix, ...substring];
}

/** Convenience wrapper that builds an index for `uids` and filters it by `query`. */
export function filterPeopleByName(
  uids: readonly string[],
  nameOf: (uid: string) => string,
  query: string,
): string[] {
  return searchPeopleIndex(buildPeopleIndex(uids, nameOf), query);
}

/** Search can hide a pick. Only a change in eligibility should remove it. */
export function retainEligibleSelections(selected: readonly string[], candidates: readonly string[]): string[] {
  if (!selected.length) return [];
  const eligible = new Set(candidates);
  return selected.filter((uid) => eligible.has(uid));
}

/** Counts how many currently selected IDs are not visible in `visibleIds`. */
export function countHiddenSelections(
  selected: readonly string[],
  visibleIds: readonly string[],
): number {
  const visible = new Set(visibleIds);
  let hidden = 0;
  for (const uid of selected) {
    if (!visible.has(uid)) hidden += 1;
  }
  return hidden;
}
