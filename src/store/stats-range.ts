const { proxy } = require('valtio');

export type StatsRangeKey = '24h' | '7d' | '30d';

export const STATS_RANGE_OPTIONS: Array<{ key: StatsRangeKey; label: string }> = [
  { key: '24h', label: '24H' },
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
];

export const STATS_RANGE_LABEL: Record<StatsRangeKey, string> = {
  '24h': '24H',
  '7d': '7D',
  '30d': '30D',
};

/** Time range selected on the overview tab; user and account lists follow it. */
export const statsRangeState: { key: StatsRangeKey } = proxy({ key: '7d' as StatsRangeKey });

export function setStatsRange(key: StatsRangeKey) {
  statsRangeState.key = key;
}

export function getStatsDateRange(rangeKey: StatsRangeKey) {
  const end = new Date();
  const start = new Date();

  if (rangeKey === '24h') {
    start.setHours(end.getHours() - 23, 0, 0, 0);
  } else if (rangeKey === '30d') {
    start.setDate(end.getDate() - 29);
  } else {
    start.setDate(end.getDate() - 6);
  }

  const toDate = (value: Date) => value.toISOString().slice(0, 10);

  return {
    start_date: toDate(start),
    end_date: toDate(end),
    granularity: rangeKey === '24h' ? ('hour' as const) : ('day' as const),
  };
}
