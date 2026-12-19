/** Results must describe a match without opening the chart. */
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';
import { queryLibrary } from './query';

const group: LibraryProject = {
  id: 'texas',
  name: 'Texas schools',
  createdAt: 0,
  archived: true,
  note: '',
  visibility: 'workspace',
};
const search = {
  description: 'Fall',
  notes: 'From TEA',
  source: 'Census',
  byline: 'Dana',
  columns: ['county', 'texas_share'],
};
const a = chartFixture('a', { title: 'Enrollment', search, projectId: group.id }).meta;
const b = chartFixture('b', { title: 'Texas data', search, updatedAt: 80 }).meta;
const c = chartFixture('c', { title: 'Notes', projectId: EXAMPLES_ID }).meta;
const d = chartFixture('d', { deletedAt: 40 }).meta;
const all = { place: 'all', now: 100 } as const;

it('separates active charts, archived projects, examples and Trash', () => {
  const rows = [a, b, c, d];
  expect([
    queryLibrary(rows, [group], all),
    queryLibrary(rows, [group], { ...all, place: { projectId: 'texas' } }),
    queryLibrary(rows, [group], { ...all, place: 'examples' }),
    queryLibrary(rows, [group], { ...all, place: 'trash' }),
  ]).toEqual([[{ chart: b }], [{ chart: a }], [{ chart: c }], [{ chart: d }]]);
});
it('ranks title hits above newer field hits and identifies the matching field', () => {
  expect(
    queryLibrary([a, b], [group], { ...all, search: ' TEXAS ', includeArchived: true }),
  ).toEqual([
    { chart: b, match: { field: 'Title', text: 'Texas data' } },
    { chart: a, match: { field: 'Column', text: 'texas_share' } },
  ]);
  expect(queryLibrary([a, b], [group], { ...all, search: 'tea' })).toEqual([
    { chart: b, match: { field: 'Notes', text: 'From TEA' } },
  ]);
  expect(
    queryLibrary([a, b], [group], { ...all, search: 'schools', includeArchived: true }),
  ).toEqual([{ chart: a, match: { field: 'Project', text: 'Texas schools' } }]);
});
it('intersects no project, chart type and waiting status without counting damaged rows as drafts', () => {
  const waiting = { ...b, id: 'pending', pendingData: true };
  const bad = { ...b, id: 'bad', status: 'damaged' as const };
  const rows = [a, b, waiting, bad];
  const filters = { ...all, includeArchived: true, projectId: null, typeLabel: b.typeLabel };
  expect([
    queryLibrary(rows, [group], { ...filters, status: 'draft' }),
    queryLibrary(rows, [group], { ...filters, status: 'waiting' }),
    queryLibrary(rows, [group], { ...filters, typeLabel: 'Map' }),
  ]).toEqual([[{ chart: b }], [{ chart: waiting }], []]);
});
