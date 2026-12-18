// The growth tree behind Main: which stage your streak has reached. Edit the stages here.

export type TreeStage = {
  /** The stage shows from this many days in a row until the next stage starts. */
  minDays: number;
  name: string;
};

/** Smallest first. The art for each is in src/tree/stages.tsx, in the same order. */
export const TREE_STAGES: readonly TreeStage[] = [
  { minDays: 0, name: 'Seed' },
  { minDays: 1, name: 'Sprout' },
  { minDays: 3, name: 'Seedling' },
  { minDays: 7, name: 'Sapling' },
  { minDays: 14, name: 'Young tree' },
  { minDays: 30, name: 'Leafy tree' },
  { minDays: 60, name: 'Full canopy' },
  { minDays: 100, name: 'Blossoming' },
  { minDays: 180, name: 'Bearing fruit' },
  { minDays: 365, name: 'By the spring' },
];

/**
 * What a broken streak does to the tree. 'reset': it goes back to the seed, since the streak is
 * 0 again. A gentler rule would go here, with the stage it falls back to.
 */
export const STREAK_BREAK = 'reset' as const;

export function treeStage(streak: number): { index: number; stage: TreeStage; next: TreeStage | null; daysToNext: number } {
  const days = STREAK_BREAK === 'reset' ? Math.max(0, streak) : streak;
  const index = TREE_STAGES.reduce((found, stage, i) => (days >= stage.minDays ? i : found), 0);
  const next = TREE_STAGES[index + 1] ?? null;
  return { index, stage: TREE_STAGES[index], next, daysToNext: next ? next.minDays - days : 0 };
}
