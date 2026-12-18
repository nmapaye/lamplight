// A group's totals since it started, opened from the top of its page: quiet times logged, days
// everyone read, and the streak.
import { useEffect } from 'react';
import { View } from 'react-native';
import type { Group } from './backend/types.ts';
import { groupTotals } from './domain/completion.ts';
import { Stat } from './progress.tsx';
import { useGroupToday, useReady } from './session.tsx';
import { PopOut } from './sheets.tsx';
import { space } from './theme.ts';
import { T, styles } from './ui.tsx';

export function GroupStats({ group, open, onClose }: { group: Group; open: boolean; onClose: () => void }) {
  const { groupOlderDays, loadOlderDays } = useReady();
  const { days, count, periods, streak } = useGroupToday(group.id);
  const older = groupOlderDays[group.id];

  // Recent days are already here. The ones before them are read the first time this opens.
  useEffect(() => {
    if (open) loadOlderDays(group.id);
  }, [open, group.id, loadOlderDays]);

  const totals = older && count !== null ? groupTotals({ ...older, ...days }, periods, count) : null;
  const since = group.createdAt?.toDate().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  return (
    <PopOut openKey={open || null} title="Group stats" onClose={onClose}>
      {since ? <T variant="caption" color="textSecondary" style={{ paddingHorizontal: space.sm }}>{`Since ${since}`}</T> : null}
      <View style={[styles.row, { alignItems: 'flex-start', marginTop: space.lg }]}>
        <Stat value={totals ? totals.quietTimes.toLocaleString() : '–'} label={totals?.quietTimes === 1 ? 'QT logged' : 'QTs logged'} />
        <Stat value={totals ? totals.completeDays.toLocaleString() : '–'} label={totals?.completeDays === 1 ? 'day everyone read' : 'days everyone read'} />
        <Stat value={String(streak)} label="group streak" leaf />
      </View>
      <T variant="caption" color="textSecondary" align="center" style={{ marginVertical: space.lg }}>
        The streak grows each day everyone in the group reads.
      </T>
    </PopOut>
  );
}
