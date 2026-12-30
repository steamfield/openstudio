/** A time reference has to fit the words around it and the proposed chart. */
import { expect, it } from 'vitest';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { tableSpec } from '../../test/generate/tables-custom';
import type { OperationCall } from '../operations/types';
import { newProject } from '../project';
import { computeRows } from './compute';
import { mapSpec } from './context.test-support';
import { checkDraftingCall, checkFigures } from './figures';

const table = newProject(
  tableSpec([
    { Region: 'North', '2023': 80, '2024': 100 },
    { Region: 'South', '2023': 100, '2024': 90 },
    { Region: 'East', '2023': 40, '2024': 60 },
    { Region: 'West', '2023': 0, '2024': 12 },
  ]),
);
const assignment = { labels: ['Region'], values: ['2024'] };
const project = applyOk(table, 'chartType.choose', { type: 'bar', assignment }).project;
const wide = { project, computed: [] };
function refusal(figure: string) {
  return {
    ok: false,
    figure,
    message: `The figure “${figure}” is not supported. Use a value from the data, or compute it with compute_rows first.`,
  };
}
function drafts(text: string): OperationCall[] {
  return [
    { name: 'annotation.add', input: { draft: { kind: 'text', x: '80', y: 'North', text } } },
    { name: 'annotation.update', input: { ref: 'annotation:peak', changes: { label: text } } },
    { name: 'axis.setTitle', input: { axis: 'x', title: text } },
    {
      name: 'sequence.set',
      input: {
        sequence: {
          version: 1,
          steps: [{ id: 'peak', atMs: 1000, durationMs: 300, spec: {}, name: text }],
        },
      },
    },
    { name: 'sequence.edit', input: { stepId: 'peak', name: text } },
    { name: 'tableColumn.setHeading', input: { ref: 'column:2024', heading: text } },
    ...['title', 'subtitle', 'footer'].map((key) => ({
      name: 'text.set' as const,
      input: { key, text },
    })),
    { name: 'text.setAltText', input: { text } },
    { name: 'tooltip.set', input: { fields: [{ field: '2024', title: text }] } },
    { name: 'document.rename', input: { title: text } },
  ];
}
it('checks year positions and unsupported measurements in every drafting operation', () => {
  for (const [text, figure] of [
    ['2024', ''],
    ['QA | Sales by region, 2024', ''],
    ['Sales in 2024', ''],
    ['2,024 sales', '2,024'],
    ['sold 2024 units', '2024'],
    ['Sales in 2023', '2023'],
    ['Sales in 2022', '2022'],
  ]) {
    for (const call of drafts(text))
      expect(checkDraftingCall(call, wide), JSON.stringify(call)).toEqual(
        figure ? refusal(figure) : { ok: true },
      );
  }
});
it('recognizes only the supported calendar syntax, without signs, units or separators', () => {
  for (const text of [
    'Sales (2024)',
    'Sales for 2024',
    'Sales during 2024',
    'Sales since 2024',
    'Sales, 2024, by region',
    'April 2024: 100',
    'Peak, Sept. 2024',
  ]) {
    expect(checkFigures(text, wide), text).toEqual({ ok: true });
  }
  for (const figure of ['+2024', '-2024', '2024%', '2024.0', '2,024', '$2024']) {
    expect(checkFigures(`Sales in ${figure}`, wide)).toEqual(refusal(figure.replace('$', '')));
  }
  for (const text of ['April 2022: 100', 'Region may 2022', 'Sales may 2024'])
    expect(checkFigures(text, wide), text).toEqual(
      refusal(text.includes('2022') ? '2022' : '2024'),
    );
  expect(checkFigures('2024 sales', wide)).toEqual({
    ok: false,
    figure: '2024',
    message: '“2024 sales” is ambiguous. Write “sales in 2024” to refer to the year.',
  });
});
it('removes only the supported occurrence of a repeated year', () => {
  expect(checkFigures('Sales in 2024 reached 100', wide)).toEqual({ ok: true });
  expect(checkFigures('Sales in 2024 reached 2024', wide)).toEqual(refusal('2024'));
});
it('requires both endpoints of a range from the proposed start and end roles', () => {
  const range = applyOk(table, 'chartType.choose', {
    type: 'range',
    assignment: { ...assignment, values: ['2023'], end: ['2024'] },
  }).project;
  for (const text of [
    'Sales from 2023 to 2024',
    'Sales, 2023 to 2024',
    'Sales, 2023–2024',
    'Sales, 2023-2024',
  ]) {
    expect(checkFigures(text, { ...wide, proposed: range })).toEqual({ ok: true });
    expect(checkFigures(text, wide)).toEqual(refusal('2023'));
    expect(checkFigures(text.replace('2024', '2025').replace('2023', '2024'), wide)).toEqual(
      refusal('2025'),
    );
    expect(checkFigures(text, { ...wide, comparisonYears: ['2023'] })).toEqual({ ok: true });
  }
});
it('matches an exact table heading only to its own field', () => {
  const heading = (field: string) =>
    checkDraftingCall(
      { name: 'tableColumn.setHeading', input: { ref: `column:${field}`, heading: '2024' } },
      { project: table, computed: [] },
    );
  expect(heading('2024')).toEqual({ ok: true });
  expect(heading('2023')).toEqual(refusal('2024'));
});
it('a long year cell and its computed maximum are not units sold', () => {
  const project = newProject(tableSpec([{ Region: 'North', Year: 2024, Sales: 100 }]));
  const maximum = computeRows(
    project,
    { transforms: [{ aggregate: [{ op: 'max', field: 'Year', as: 'latest' }], groupby: [] }] },
    { sendRows: true },
  );
  expect(checkFigures('Sales in 2024', { project, computed: [] })).toEqual({ ok: true });
  for (const computed of [[], [maximum]])
    expect(checkFigures('sold 2024 units', { project, computed })).toEqual(refusal('2024'));
  const sales = newProject(tableSpec([{ Year: 2024, Sales: 2024 }]));
  expect(checkFigures('sold 2024 units', { project: sales, computed: [] })).toEqual({ ok: true });
});
it('refuses dates and hidden years as measurements on map points', () => {
  const spec = mapSpec();
  const project = newProject({
    ...spec,
    points: { ...spec.points, data: [{ ...spec.points.data[0], date: '2024-02-29' }] },
  });
  expect(checkFigures('Sales in 2024', { project, computed: [] })).toEqual({ ok: true });
  expect(checkFigures('sold 2024 units', { project, computed: [] })).toEqual(refusal('2024'));
  expect(
    checkFigures('Sales in 2024', {
      project: { ...project, columns: { date: { hidden: true } } },
      computed: [],
    }),
  ).toEqual(refusal('2024'));
});

it('allows the mapped symbol size year but not an unmapped numeric point column', () => {
  const spec = mapSpec();
  const project = newProject({
    ...spec,
    points: {
      ...spec.points,
      data: [{ ...spec.points.data[0], '2023': 30, '2024': 40 }],
      size: { field: '2024', type: 'quantitative' },
    },
  });
  expect(checkFigures('Sales in 2024', { project, computed: [] })).toEqual({ ok: true });
  expect(checkFigures('Sales in 2023', { project, computed: [] })).toEqual(refusal('2023'));
});

it('uses elapsed time as a measure alongside the calendar year', () => {
  const project = newProject(tableSpec([{ Runner: 'A', Time: 12.4, Year: 2024 }]));
  const source = { project, computed: [] };
  expect(checkFigures('A ran 12.4 seconds', source)).toEqual({ ok: true });
  expect(checkFigures('Results in 2024', source)).toEqual({ ok: true });
  expect(checkFigures('A ran 2024 seconds', source)).toEqual(refusal('2024'));
});

it('checks four-digit quantities against the data in calendar positions', () => {
  const project = newProject(tableSpec([{ Team: 'A', Stores: 2000, Season: 2023, Wins: 5 }]));
  const source = { project, computed: [] };
  for (const text of ['A opened in 2000 stores', 'Wins in 2023', 'Wins, 2023'])
    expect(checkFigures(text, source), text).toEqual({ ok: true });
  expect(checkFigures('Wins from 2023 to 2025', source)).toEqual(refusal('2025'));
});

it('accepts exact period names without treating their digits as quantities', () => {
  for (const [field, first, last, digits] of [
    ['Year', '2018-19', '2019-20', '2019'],
    ['Period', 'FY2023', 'FY2024', '2024'],
    ['Date', '2017-2018', '2019-2022', '2022'],
  ]) {
    const project = newProject(
      tableSpec([
        { [field]: first, Sales: 12 },
        { [field]: last, Sales: 35 },
      ]),
    );
    const source = { project, computed: [] };
    expect(checkFigures(`Sales peaked in ${last}`, source), last).toEqual({ ok: true });
    expect(checkFigures(`sold ${digits} units`, source)).toEqual(refusal(digits));
    expect(checkFigures('Sales in 2019-2025', source)).toEqual(refusal('2019'));
  }
});
