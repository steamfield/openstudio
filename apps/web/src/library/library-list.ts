/** Filters the library and formats the chart count and edit times. */

import type { ChartMeta } from '@openstudio/library/types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const CALENDAR = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

/** Whether the chart title matches the search. */
export function matchesSearch(meta: ChartMeta, search: string): boolean {
  return meta.title.toLowerCase().includes(search.trim().toLowerCase());
}

/** The charts shown for the current search. */
export function visibleCharts(charts: ChartMeta[], search: string): ChartMeta[] {
  return charts.filter((chart) => matchesSearch(chart, search));
}

/** The chart and damaged-file counts shown above the rows. */
export function countLine(charts: ChartMeta[]): string {
  const count = charts.length;
  if (count === 0) return 'No charts yet';
  const damaged = charts.filter(({ status }) => status === 'damaged').length;
  const label = count === 1 ? '1 chart' : `${count} charts`;
  return damaged ? `${label}, ${damaged} damaged` : label;
}

/** A relative or calendar label for the chart's last edit. */
export function editedLabel(updatedAt: number, now: number): string {
  const elapsed = now - updatedAt;
  if (elapsed < MINUTE) return 'Edited just now';
  if (elapsed < HOUR) return `Edited ${RELATIVE.format(-Math.floor(elapsed / MINUTE), 'minute')}`;
  if (elapsed < DAY) return `Edited ${RELATIVE.format(-Math.floor(elapsed / HOUR), 'hour')}`;
  if (elapsed < WEEK) return `Edited ${RELATIVE.format(-Math.floor(elapsed / DAY), 'day')}`;
  if (elapsed <= 60 * DAY) return `Edited ${RELATIVE.format(-Math.floor(elapsed / WEEK), 'week')}`;
  return `Edited ${CALENDAR.format(updatedAt)}`;
}
