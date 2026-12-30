/** Finds an unambiguous grouped trend in the rows a replacement actually prepared. */
import { profileColumns } from '../chart-types/assign';
import type { ColumnAssignment } from '../chart-types/types';
import type { StudioProject } from '../project';
import { calendar, columnYears } from './source-coverage';

interface LineReview {
  assignment?: ColumnAssignment;
  notices: string[];
}

function lineFields(project: StudioProject) {
  const { columns } = profileColumns(project.spec);
  const times: string[] = [];
  const measures: string[] = [];
  const groups: string[] = [];
  for (const { field, type } of columns) {
    if (project.columns?.[field]?.hidden) continue;
    const years = columnYears(project.spec.data, field, type);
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
  const fields = lineFields(project);
  if (!fields) return { notices: [] };
  const { time, measure, group } = fields;
  const periods = new Map<string, Set<string>>();
  let incomplete = false;
  for (const row of project.spec.data) {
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
