import type { ChartMeta } from '../store/types';

/** Whether the chart title matches the search. */
export function matchesSearch(_meta: ChartMeta, _search: string): boolean {
  throw new Error('not implemented: matchesSearch');
}

/** The charts shown for the current search. */
export function visibleCharts(_charts: ChartMeta[], _search: string): ChartMeta[] {
  throw new Error('not implemented: visibleCharts');
}

/** The chart and damaged-file counts shown above the rows. */
export function countLine(_charts: ChartMeta[]): string {
  throw new Error('not implemented: countLine');
}

/** A relative or calendar label for the chart's last edit. */
export function editedLabel(_updatedAt: number, _now: number): string {
  throw new Error('not implemented: editedLabel');
}
