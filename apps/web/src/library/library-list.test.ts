/** Verifies chart filtering and library row captions. */
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';
import { countLine, createdLabel, editedLabel, namesPeople, rowEditedLabel } from './library-list';
import { queryLibrary } from './query';

const charts = [
  chartFixture('annual', { title: 'Annual Revenue' }).meta,
  chartFixture('prices', { title: 'Home Prices' }).meta,
  chartFixture('sales', { title: 'Regional Sales' }).meta,
  chartFixture('rain', { title: 'Monthly Rainfall' }).meta,
  chartFixture('ward', { title: 'Council votes by ward' }).meta,
  chartFixture('broken', { title: 'Damaged chart', status: 'damaged' }).meta,
].map(({ search: _search, ...meta }) => meta);

it('matches titles case-insensitively and trims search whitespace', () => {
  const visibleCharts = (search: string) =>
    queryLibrary(charts, [], { place: 'all', search, now: 100 }).map((row) => row.chart);
  expect(visibleCharts('  rEVENuE  ')).toEqual([charts[0]]);
  expect(
    visibleCharts('  ')
      .map((row) => row.id)
      .sort(),
  ).toEqual(['annual', 'broken', 'prices', 'rain', 'sales', 'ward']);
  expect(visibleCharts('no title matches')).toEqual([]);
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

it.each([
  [undefined, 'Edited 2 minutes ago'],
  [{ id: 'luis', name: 'Luis Ortega' }, 'Edited 2 minutes ago by Luis Ortega'],
  [{ id: 'removed', name: null }, 'Edited 2 minutes ago by a former member'],
])('describes an edit with attribution %j', (person, expected) => {
  expect(editedLabel(now - 120_000, now, person)).toBe(expected);
});

it.each([
  [{ id: 'dana', name: 'Dana Reyes' }, 'Created by Dana Reyes'],
  [{ id: 'removed', name: null }, 'Created by a former member'],
  [undefined, null],
])('describes the creator %j', (person, expected) => {
  expect(createdLabel(person)).toBe(expected);
});

it.each([
  [{}, 'Edited last week'],
  [{ createdBy: { id: 'dana', name: 'Dana Reyes' } }, 'Edited on disk, last week'],
  [
    { createdBy: { id: 'dana', name: 'Dana Reyes' }, updatedBy: { id: 'luis', name: null } },
    'Edited last week by a former member',
  ],
  [{ updatedBy: { id: 'luis', name: 'Luis Ortega' } }, 'Edited last week by Luis Ortega'],
])('captions a library row %j', (people, expected) => {
  const meta = { ...charts[0], updatedAt: now - 8 * 86_400_000, ...people };
  expect(rowEditedLabel(meta, now)).toBe(expected);
});

it('shares the attribution columns when any chart names a member', () => {
  const ada = { id: 'ada', name: 'Ada' };
  expect([
    namesPeople([]),
    namesPeople(charts),
    namesPeople([...charts, { ...charts[0], id: 'by-ada', updatedBy: ada }]),
    namesPeople([{ ...charts[0], createdBy: ada }, ...charts]),
  ]).toEqual([false, false, true, true]);
});
