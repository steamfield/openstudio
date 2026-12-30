/** Finds an unambiguous grouped trend in the rows a replacement actually prepared. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { profileColumns } from '../chart-types/assign';
import type { ColumnAssignment, ColumnProfile } from '../chart-types/types';
import type { StudioProject } from '../project';
import { calendar, columnYears, timeField } from './source-coverage';

interface LineReview {
  assignment?: ColumnAssignment;
  notices: string[];
}

function lineFields(columns: ColumnProfile['columns'], rows: readonly DataRow[]) {
  const times: string[] = [];
  const measures: string[] = [];
  const groups: string[] = [];
  for (const { field, type } of columns) {
    const years = columnYears(rows, field, type);
    if (years === 'ambiguous') return;
    if (years) times.push(field);
    else if (type === 'number') measures.push(field);
    else groups.push(field);
  }
  if (times.length === 1 && measures.length === 1 && groups.length === 1)
    return { time: times[0], measure: measures[0], group: groups[0] };
}

/** For dates without a declared cadence, flag holes only at dates seen in another series. */
function dateGaps(periods: Map<string, Set<string>>) {
  const dates = [...new Set([...periods.values()].flatMap((series) => [...series]))].sort();
  if (dates.every((date) => date.length === 4)) return [];
  const following = new Map(dates.map((date, index) => [date, dates[index + 1]]));
  const gaps: string[] = [];
  for (const [name, series] of periods) {
    const ordered = [...series].sort();
    for (let index = 1; index < ordered.length; index++) {
      const expected = following.get(ordered[index - 1]);
      if (expected && expected !== ordered[index]) {
        gaps.push(`${name} is missing ${expected}.`);
        break;
      }
    }
  }
  return gaps;
}

/**
 * Suggests a line only when at least one named group has two usable periods.
 * Duplicate observations explain why only the table is offered.
 * @throws Error when the prepared columns cannot be read.
 */
export function importLine(project: StudioProject): LineReview {
  const columns = profileColumns(project.spec).columns.filter(
    ({ field }) => !project.columns?.[field]?.hidden,
  );
  return reviewLine(columns, project.spec.data);
}

/** Only treat a number as a year when it identifies time in an unambiguous grouped trend. */
export function numericSeriesYear(columns: ColumnProfile['columns'], rows: readonly DataRow[]) {
  const candidates = columns.filter(({ field, type }) => type === 'number' && timeField(field));
  if (!candidates.length) return;
  const time = reviewLine(columns, rows).assignment?.labels?.[0];
  return candidates.find(({ field }) => field === time)?.field;
}

function reviewLine(columns: ColumnProfile['columns'], rows: readonly DataRow[]): LineReview {
  const fields = lineFields(columns, rows);
  if (!fields) return { notices: [] };
  const { time, measure, group } = fields;
  const periods = new Map<string, Set<string>>();
  let incomplete = false;
  for (const row of rows) {
    const name = row[group];
    if (typeof name !== 'string' || !name.trim()) return { notices: [] };
    const period = calendar(row[time]);
    if (!period || !Number.isFinite(row[measure])) {
      incomplete = true;
      continue;
    }
    const series = periods.get(name) ?? new Set();
    if (series.has(period))
      return {
        notices: [
          `More than one row has the same ${group} and ${time}. Choose a different grouping for a line chart.`,
        ],
      };
    series.add(period);
    periods.set(name, series);
  }
  if (![...periods.values()].some((series) => series.size >= 2)) return { notices: [] };
  const notices = incomplete ? [`Some rows have no usable ${time} or ${measure}.`] : [];
  for (const [name, series] of periods)
    if (series.size === 1) notices.push(`${name} has only one observation.`);
  return {
    assignment: { labels: [time], values: [measure], groupBy: [group] },
    notices: [...notices, ...dateGaps(periods)],
  };
}
