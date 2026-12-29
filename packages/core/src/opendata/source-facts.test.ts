/** Query evidence and prepared observations across edits, filtering and restored snapshots. */
import { expect, it } from 'vitest';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { sequentialIds } from '../../test/generate/ids';
import { dataTable, tableSpec } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { recordOperation, redoHistory, undoHistory, undoLabel } from '../history';
import { newProject, prepareProject } from '../project';
import { acceptedSource, matchesAcceptedSource } from './accepted-source';
import { queryOrigin } from './query-origin';
import { periodYears, sourceFacts } from './source-facts';

const title = 'Median household income';
const metadata = {
  title,
  datasets: ['census/median-household-income'],
  retrievedAt: '1970-01-01T00:00:00.000Z',
};
const missing = { kind: 'unavailable', reason: 'notStated' };
const year = { kind: 'verified', field: 'year', coverage: { kind: 'values', values: ['2024'] } };
function origin(condition: string) {
  const saved = queryOrigin(
    {
      title,
      sql: `SELECT state_name, median_household_income FROM census/median-household-income WHERE ${condition} AND state_name NOT IN ('District of Columbia', 'Puerto Rico') ORDER BY median_household_income DESC LIMIT 5`,
    },
    0,
  );
  if (!saved.ok) throw Error(saved.reason);
  return saved.origin;
}
const income = {
  ...newProject(tableSpec([{ state_name: 'Massachusetts', median_household_income: 104828 }])),
  dataOrigin: origin('year = 2024'),
};
it('uses the accepted income filter without a returned year and loses it on source edits', () => {
  const snapshot = acceptedSource(income);
  const edit = applyOk(income, 'data.editSource', {
    source: [{ state_name: 'Massachusetts', median_household_income: 100000 }],
  });
  expect(edit.label).toBe('Edit the data');
  const history = recordOperation(
    { past: [], present: income, future: [] },
    edit.project,
    edit.label,
  );
  const undone = undoHistory(history);
  expect(undoLabel(history)).toBe('Edit the data');
  const before = { ...metadata, filter: year, observed: missing, conflict: false };
  expect(
    [income, history.present, undone.present, redoHistory(undone).present].map((project) =>
      sourceFacts(project, { accepted: matchesAcceptedSource(project, snapshot) }),
    ),
  ).toEqual([before, undefined, before, undefined]);
});
it('an unaccepted filter supports no claim after row substitution', () => {
  const copy = { ...income, source: [{ state_name: 'Private', median_household_income: 1 }] };
  const facts = sourceFacts(copy, {
    accepted: matchesAcceptedSource(copy, acceptedSource(income)),
  });
  expect(facts).toEqual({
    ...metadata,
    filter: { ...year, kind: 'unverified' },
    observed: missing,
    conflict: false,
  });
  expect(periodYears(facts!)).toEqual([]);
});
it('checks contradictions before chart filters and recomputes coverage on a compatible replacement', () => {
  const project = {
    ...newProject(
      tableSpec([
        { Month: 'A', Visits: 1, year: 2023 },
        { Month: 'B', Visits: 2, year: 2024 },
      ]),
    ),
    dataOrigin: origin('year = 2024'),
  };
  const filtered = prepareProject(project, [
    {
      kind: 'filter',
      id: 'one',
      owner: 'data',
      match: 'all',
      conditions: [{ column: 'year', op: 'equals', value: '2024' }],
    },
  ]);
  const facts = sourceFacts(filtered, { accepted: true });
  expect(facts).toEqual({ ...metadata, filter: year, observed: year, conflict: true });
  expect(periodYears(facts!)).toEqual([]);
  const originNext = origin('year BETWEEN 2023 AND 2025');
  const next = applyOk(filtered, 'data.importOpenData', {
    imported: importDelimited(
      dataTable([
        { Month: 'C', Visits: 3, year: 2024 },
        { Month: 'D', Visits: 4, year: 2025 },
      ]).csv,
      sequentialIds('import'),
    ),
    origin: originNext,
    credit: { text: 'Census', href: originNext.url },
    mapping: { Month: 'Month', Visits: 'Visits', year: 'year' },
  });
  expect(next.label).toBe('Use OpenData data');
  const sorted = prepareProject(next.project, [
    ...next.project.recipe,
    {
      kind: 'sort',
      owner: 'data',
      id: 'order',
      by: [{ column: 'Visits', direction: 'descending' }],
    },
  ]);
  expect(
    sourceFacts(sorted, { accepted: matchesAcceptedSource(sorted, acceptedSource(next.project)) }),
  ).toEqual({
    ...metadata,
    filter: { ...year, coverage: { kind: 'range', from: '2023', to: '2025', bounds: '[]' } },
    observed: year,
    conflict: false,
  });
});
it('uses visible calendar observations on unsupported queries without sharing a list of dates', () => {
  const project = {
    ...newProject(tableSpec([{ date: '2020-02-29' }, { date: '2022-01-01' }])),
    dataOrigin: origin('year > 2021'),
  };
  const facts = sourceFacts(project, { accepted: false });
  expect(facts).toEqual({
    ...metadata,
    filter: { kind: 'unavailable', reason: 'ambiguous' },
    observed: {
      kind: 'verified',
      field: 'date',
      coverage: { kind: 'values', values: ['2020', '2022'] },
    },
    conflict: false,
  });
  expect(periodYears(facts!)).toEqual(['2020', '2022']);
  expect(
    sourceFacts({ ...project, columns: { date: { hidden: true } } }, { accepted: false })?.observed,
  ).toEqual(missing);
  expect(
    sourceFacts(
      { ...newProject(tableSpec([{ date: '2023-02-29' }])), dataOrigin: project.dataOrigin },
      { accepted: false },
    )?.observed,
  ).toEqual({ kind: 'unavailable', reason: 'ambiguous' });
});

it('observes the year alongside a numeric time measure', () => {
  const project = {
    ...newProject(tableSpec([{ Runner: 'A', Time: 12.4, year: 2024 }])),
    dataOrigin: income.dataOrigin,
  };
  expect(sourceFacts(project, { accepted: true })).toEqual({
    ...metadata,
    filter: year,
    observed: year,
    conflict: false,
  });
});

it('keeps the period ambiguous when a declared date has an unreadable cell', () => {
  const spec = tableSpec([{ Finish: 'unknown', year: 2024 }], {
    fields: { Finish: { type: 'date' } },
  });
  const project = { ...newProject(spec), dataOrigin: income.dataOrigin };
  expect(sourceFacts(project, { accepted: true })).toEqual({
    ...metadata,
    filter: year,
    observed: { kind: 'unavailable', reason: 'ambiguous' },
    conflict: false,
  });
});
