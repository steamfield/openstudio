/** Filters the library and formats the chart count and edit times. */

import type { ChartPerson } from '@openstudio/library/chart-person';
import type { ChartMeta } from '@openstudio/library/types';
import { chartHash, DEFAULT_ROUTE } from '../app/routes';
import { personName } from '../charts/store-words';

/** Open a waiting draft on Data, where the author can resume or paste a table. */
export function libraryChartHash({
  id,
  pendingData,
}: Pick<ChartMeta, 'id' | 'pendingData'>): string {
  return chartHash(id, pendingData ? { name: 'data' } : DEFAULT_ROUTE);
}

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
export function editedLabel(updatedAt: number, now: number, updatedBy?: ChartPerson): string {
  const label = `Edited ${editTime(updatedAt, now)}`;
  return updatedBy ? `${label} by ${personName(updatedBy)}` : label;
}

/** The library row's edit caption; an attributed chart with no editor changed on disk. */
export function rowEditedLabel(meta: ChartMeta, now: number): string {
  if (meta.createdBy && !meta.updatedBy) return `Edited on disk, ${editTime(meta.updatedAt, now)}`;
  return editedLabel(meta.updatedAt, now, meta.updatedBy);
}

/** Whether any chart names a member, so every row shares the attribution columns. */
export function namesPeople(charts: ChartMeta[]): boolean {
  return charts.some(
    ({ createdBy, updatedBy }) => createdBy !== undefined || updatedBy !== undefined,
  );
}

/** Names the chart's creator only when the server supplies attribution. */
export function createdLabel(createdBy?: ChartPerson): string | null {
  return createdBy ? `Created by ${personName(createdBy)}` : null;
}

/** Formats the saved edit time independently of member attribution. */
function editTime(updatedAt: number, now: number): string {
  const elapsed = now - updatedAt;
  if (elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return RELATIVE.format(-Math.floor(elapsed / MINUTE), 'minute');
  if (elapsed < DAY) return RELATIVE.format(-Math.floor(elapsed / HOUR), 'hour');
  if (elapsed < WEEK) return RELATIVE.format(-Math.floor(elapsed / DAY), 'day');
  if (elapsed <= 60 * DAY) return RELATIVE.format(-Math.floor(elapsed / WEEK), 'week');
  return CALENDAR.format(updatedAt);
}
