/** Pins the group choices, acceptance rules and visible scope of public-data revisions. */
import { pendingTableProject } from '@openstudio/core/new-chart';
import { acceptedSource } from '@openstudio/core/opendata/accepted-source';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { newProject } from '@openstudio/core/project';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { cohortProblem, scopeNotes, trendChoices } from './cohort';

function snapshot(names: string[], years?: number[]) {
  const saved = queryOrigin(
    {
      title: 'Rent',
      sql: `SELECT State, Rent${years ? ', Year' : ''} FROM "hud/fair-market-rents"${years ? '' : ' WHERE Year = 2024'}`,
    },
    0,
  );
  if (!saved.ok) throw Error(saved.reason);
  const rows = names.map((State, i) => ({
    State,
    Rent: 900 + i,
    ...(years && { Year: years[i] }),
  }));
  return { ...newProject(tableSpec(rows)), dataOrigin: saved.origin };
}

const states = ['Illinois', 'Iowa'];
const fixed = { field: 'State', names: states };
const project = snapshot(states);
const extended = importedFromResult({
  columns: ['State', 'Rent', 'Year'],
  rows: [
    [' Iowa ', 900, 2024],
    ['Illinois', 901, 2024],
    ['Illinois', 880, 2023],
  ],
});

it('uses a verified single-year filter only for the accepted source', () => {
  const accepted = acceptedSource(project);
  expect(trendChoices(project, accepted)).toEqual([
    {
      label: 'These same 2 states',
      question:
        'Show Rent over time for only these 2 states in every year: Illinois, Iowa. Keep the current measure and units.',
      cohort: fixed,
    },
    {
      label: "Each year's top 2 states",
      question:
        "Show Rent over time for each year's top 2 states. The states can change each year. Keep the current measure and units.",
    },
    {
      label: 'All available states',
      question: 'Show Rent over time for all available states. Keep the current measure and units.',
    },
  ]);
  expect(trendChoices(project, undefined)).toBeUndefined();
  expect(trendChoices(snapshot(['Ohio', 'Iowa']), accepted)).toBeUndefined();
  const months = {
    ...project,
    ...newProject(
      tableSpec([
        { State: 'Illinois', date: '2024-01-01', Rent: 900 },
        { State: 'Iowa', date: '2024-02-01', Rent: 1000 },
      ]),
    ),
  };
  expect(trendChoices(months, acceptedSource(months))).toBeUndefined();
});

const twenty = Array.from({ length: 20 }, (_, i) => `Region ${i + 1}`);
it('allows twenty names, preserves case and trims only outside spaces', () => {
  const names = ['Iowa', ' iowa ', ...twenty.slice(2)];
  const chart = snapshot(names);
  expect(trendChoices(chart, acceptedSource(chart))?.[0].cohort).toEqual({
    field: 'State',
    names: ['Iowa', 'iowa', ...twenty.slice(2)],
  });
  expect(cohortProblem(project, extended, fixed)).toBeUndefined();
  expect(cohortProblem(project, extended, { field: 'State', names: ['Illinois', 'iowa'] })).toBe(
    'This result does not keep the same 2 states.',
  );
});

it('requires two to twenty unique nonblank names for a fixed choice or restored request', () => {
  for (const names of [
    ['Iowa'],
    [...twenty, 'Region 21'],
    [...states, '  '],
    [...states, ' Iowa '],
  ]) {
    const chart = snapshot(names);
    expect(trendChoices(chart, acceptedSource(chart))).toEqual([]);
    expect(cohortProblem(chart, extended, { field: 'State', names })).toBe(
      'Choose 2 to 20 distinct groups with nonblank names.',
    );
  }
});

it('refuses a missing group column or a blank extra row even when all names match', () => {
  const missing = importedFromResult({ columns: ['Rent'], rows: [[1200]] });
  expect(cohortProblem(project, missing, fixed)).toBe(
    'This result has no “State” column to check the chosen states.',
  );
  const blank = importedFromResult({
    columns: ['State', 'Rent'],
    rows: [
      ['Illinois', 1200],
      ['Iowa', 900],
      [' ', 950],
    ],
  });
  expect(cohortProblem(project, blank, fixed)).toBe('This result does not keep the same 2 states.');
  expect(cohortProblem(project, missing, undefined)).toBeUndefined();
});

it('reports the missing dates by group and changed measures and units', () => {
  const chart = snapshot(states, [2024, 2024]);
  chart.spec.fields = { Rent: { unit: 'USD' } };
  const proposed = importedFromResult({
    columns: ['State', 'Share', 'Year'],
    rows: [
      ['Illinois', '10%', 2022],
      ['Iowa', '12%', 2022],
      ['Illinois', '15%', 2024],
      ['Iowa', '13%', null],
    ],
  });
  expect(scopeNotes(chart, proposed)).toEqual([
    { kind: 'groups', text: '2 states now, 2 in this result.' },
    { kind: 'rows', text: '2 rows now, 4 in this result.' },
    { kind: 'dates', text: '2024 now, 2022–2024 in this result.' },
    { kind: 'measure', text: 'Measure changed from Rent to Share.', changed: true },
    { kind: 'units', text: 'Units changed from USD to %.', changed: true },
    { kind: 'gap', text: '1 row in this result has a missing group, period or value.' },
    { kind: 'gap', text: 'Illinois is missing 2023.' },
    { kind: 'gap', text: 'Iowa is missing 2023, 2024.' },
  ]);
});

it('does not compare the placeholder row with the first public result', () => {
  expect(scopeNotes(pendingTableProject('Rent'), extended)).toEqual([]);
});

it('uses the mapped state column ahead of other text when checking scope', () => {
  const chart = choroplethProject({
    rows: [
      { Area: 'Midwest', State: 'Iowa', Rent: 900 },
      { Area: 'Midwest', State: 'Illinois', Rent: 1200 },
    ],
    measure: 'Rent',
  });
  expect(scopeNotes(chart, extended)).toEqual([
    { kind: 'groups', text: '2 states now, 2 in this result.' },
    { kind: 'rows', text: '2 rows now, 3 in this result.' },
    { kind: 'dates', text: 'No dates now, 2023–2024 in this result.' },
    { kind: 'measure', text: 'Rent' },
    { kind: 'units', text: 'Units not reported.' },
    { kind: 'gap', text: 'Iowa is missing 2023.' },
  ]);
});

it('keeps the mapped measure and flags a different set of the same size', () => {
  const chart = {
    ...chartProject('bar', {
      refine: 0,
      table: dataTable(
        [
          { State: 'Illinois', Year: 2024, Population: 123, Rent: 1200 },
          { State: 'Iowa', Year: 2024, Population: 456, Rent: 900 },
        ],
        { roles: { labels: ['State'], values: ['Rent'] } },
      ),
    }),
    dataOrigin: project.dataOrigin,
  };
  chart.spec.fields = {
    ...chart.spec.fields,
    Rent: { ...chart.spec.fields?.Rent, label: 'Monthly rent' },
  };
  const proposed = importedFromResult({
    columns: ['State', 'Population', 'Rent', 'Year'],
    rows: [
      ['Illinois', 123, 1200, 2024],
      ['Ohio', 789, 950, 2024],
    ],
  });
  expect(trendChoices(chart, acceptedSource(chart))?.[0]).toEqual({
    label: 'These same 2 states',
    question:
      'Show Monthly rent over time for only these 2 states in every year: Illinois, Iowa. Keep the current measure and units.',
    cohort: fixed,
  });
  expect(scopeNotes(chart, proposed)).toEqual([
    { kind: 'groups', text: '2 states now, 2 in this result.' },
    { kind: 'groups', text: 'The group names changed.' },
    { kind: 'rows', text: '2 rows now, 2 in this result.' },
    { kind: 'dates', text: '2024 now, 2024 in this result.' },
    { kind: 'measure', text: 'Monthly rent' },
    { kind: 'units', text: 'Units not reported.' },
  ]);
  expect(cohortProblem(chart, proposed, fixed)).toBe(
    'This result does not keep the same 2 states.',
  );
});
