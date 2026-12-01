import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';
import { countLine, editedLabel, matchesSearch, visibleCharts } from './library-list';

const charts = [
  chartFixture('annual', { title: 'Annual Revenue' }).meta,
  chartFixture('prices', { title: 'Home Prices' }).meta,
  chartFixture('sales', { title: 'Regional Sales' }).meta,
  chartFixture('rain', { title: 'Monthly Rainfall' }).meta,
  chartFixture('ward', { title: 'Council votes by ward' }).meta,
  chartFixture('broken', { title: 'Damaged chart', status: 'damaged' }).meta,
];

it('matches titles case-insensitively and trims search whitespace', () => {
  expect(matchesSearch(charts[0], '  rEVENuE  ')).toBe(true);
  expect(matchesSearch(charts[1], '  rEVENuE  ')).toBe(false);
  expect(visibleCharts(charts, '  rEVENuE  ')).toEqual([charts[0]]);
  expect(visibleCharts(charts, '  ')).toEqual(charts);
  expect(visibleCharts(charts, 'no title matches')).toEqual([]);
});

it.each([
  ['6 charts, 1 damaged', charts],
  ['1 chart', [charts[0]]],
  ['No charts yet', []],
] as const)('describes the visible charts as "%s"', (label, metas) => {
  expect(countLine([...metas])).toBe(label);
});

const hour = 60 * 60 * 1000;
const day = 24 * hour;
const now = new Date(2026, 4, 20, 12).getTime();

it.each([
  [0, 'Edited just now'],
  [2 * hour, 'Edited 2 hours ago'],
  [day, 'Edited yesterday'],
  [3 * day, 'Edited 3 days ago'],
  [7 * day, 'Edited last week'],
  [14 * day, 'Edited 2 weeks ago'],
])('describes an edit %s ms ago as "%s"', (elapsed, label) => {
  expect(editedLabel(now - elapsed, now)).toBe(label);
});

it('uses a calendar date for an edit over 60 days ago', () => {
  const date = new Date(2026, 2, 10, 12);
  const label = editedLabel(date.getTime(), now);
  expect(label).toMatch(/^Edited .*Mar.*10/);
  expect(label).not.toMatch(/ago/);
});
