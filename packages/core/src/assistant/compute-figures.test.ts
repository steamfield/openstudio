/** Compute tool: figure checks on drafted prose, display precision of computed values and the model-facing refusal sentences. */
import { expect, it } from 'vitest';
import { withRows } from '../../test/assistant-fixtures';
import { applyOperation } from '../operations/apply';
import type { OperationCall } from '../operations/types';
import type { StudioProject } from '../project';
import { computeRows } from './compute';
import { checkDraftingCall, checkFigures } from './figures';

function applyChartCall(project: StudioProject, call: OperationCall): StudioProject {
  const applied = applyOperation(project, call, { newId: () => 'test-id', now: () => 0 });
  if (!applied.ok) throw new Error(applied.message, { cause: applied });
  return applied.project;
}

function formattedVisits(rows = [{ Month: 'A', Visits: 16.25 }], format = '.1f'): StudioProject {
  return applyChartCall(withRows(rows), { name: 'axis.setFormat', input: { axis: 'y', format } });
}

function refused(figure: string) {
  return {
    ok: false,
    figure,
    message: `The figure “${figure}” is not supported. Use a value from the data, or compute it with compute_rows first.`,
  };
}

const documentArea = 'document';

it('uses a column format even when the drafted number has fewer decimals', () => {
  const project = withRows([{ Month: 'A', Visits: 16.25 }]);
  const formatted = applyChartCall(project, {
    name: 'axis.setFormat',
    input: { axis: 'y', format: '.1f' },
  });
  expect(checkFigures('Visits were 16', { project: formatted, computed: [] })).toEqual({
    ok: false,
    figure: '16',
    message:
      'The figure “16” is not supported. Use a value from the data, or compute it with compute_rows first.',
  });
});

it("keeps an unformatted value's own decimals", () => {
  const source = { project: withRows([{ Month: 'A', Visits: 16.25 }]), computed: [] };
  expect(checkFigures('Visits were 16.25', source)).toEqual({ ok: true });
  expect(checkFigures('Visits were 16.3', source)).toEqual({
    ok: false,
    figure: '16.3',
    message:
      'The figure “16.3” is not supported. Use a value from the data, or compute it with compute_rows first.',
  });
});

it('checks annotation labels and alt text without treating anchors as prose', () => {
  const source = { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] };
  for (const call of [
    {
      name: 'annotation.update' as const,
      input: { ref: 'annotation:line', changes: { label: 'Total 999', y: '500' } },
    },
    { name: 'text.setAltText' as const, input: { text: 'Total 999' } },
  ]) {
    expect(checkDraftingCall(call, source)).toEqual({
      ok: false,
      figure: '999',
      message:
        'The figure “999” is not supported. Use a value from the data, or compute it with compute_rows first.',
    });
  }
  expect(
    checkDraftingCall(
      { name: 'annotation.update', input: { ref: 'annotation:line', changes: { y: '500' } } },
      source,
    ),
  ).toEqual({ ok: true });
});

it('refuses an explicit wrong sign at display precision and in percentages', () => {
  const source = {
    project: formattedVisits([
      { Month: 'A', Visits: 42 },
      { Month: 'B', Visits: -0.25 },
    ]),
    computed: [],
  };
  for (const figure of ['-42', '−42', '+25%'])
    expect(checkFigures(`Change was ${figure}`, source)).toEqual(refused(figure));
  expect(checkFigures('Fell 25%', source)).toEqual({ ok: true });
});

it.each([
  { text: '2019-2023', values: [2019, 2023] },
  { text: 'COVID-19', values: [19] },
  { text: 'Fell 42', values: [-42] },
])('[12,13] reads signs and absolute values: $text', ({ text, values }) => {
  expect(
    checkFigures(text, {
      project: withRows(
        values.map((Visits, i) => ({ Month: String.fromCharCode(65 + i), Visits })),
      ),
      computed: [],
    }),
  ).toEqual({ ok: true });
});

it.each([
  {
    rows: [
      { Month: 'A', Visits: 10 },
      { Month: 'B', Visits: 13 },
    ],
    format: '.0f',
    text: 'Mean was 12',
  },
  {
    rows: [
      { Month: 'A', Visits: 0.1 },
      { Month: 'B', Visits: 0.4 },
    ],
    format: undefined,
    text: 'Mean was 0.3',
  },
])('[14] computed aliases inherit source precision: $text', ({ rows, format, text }) => {
  const project = format ? formattedVisits(rows, format) : withRows(rows);
  const computed = computeRows(
    project,
    {
      transforms: [{ aggregate: [{ op: 'mean', field: 'Visits', as: 'average' }], groupby: [] }],
    },
    { sendRows: true },
  );
  expect(computed.sources).toEqual({ average: 'Visits' });
  expect(checkFigures(text, { project, computed: [computed] })).toEqual({ ok: true });
  expect(checkFigures('Mean was 999', { project, computed: [computed] })).toEqual(refused('999'));
});

it('[14,15] rounds a computed ratio at the first operand’s source precision', () => {
  const project = withRows([
    { Month: 'A', Visits: 0.1 },
    { Month: 'B', Visits: 0.2 },
  ]);
  const computed = computeRows(
    project,
    {
      transforms: [{ calculate: { op: '/', field: 'Visits', value: 3 }, as: 'ratio' }],
      columns: ['ratio'],
    },
    { sendRows: true },
  );
  expect(checkFigures('The ratio was 3%', { project, computed: [computed] })).toEqual({ ok: true });
});

it('[15] reads unformatted proportions as rounded percentages', () => {
  const project = withRows([{ Month: 'A', Visits: 0.253 }]);
  expect(checkFigures('Rate was 25.3%', { project, computed: [] })).toEqual({ ok: true });
  expect(checkFigures('Rate was 25.4%', { project, computed: [] })).toEqual(refused('25.4%'));
});

it('[16,23] retains axis, tooltip and label display formats', () => {
  let project = applyChartCall(withRows([{ Month: 'A', Visits: 16.25 }]), {
    name: 'chartType.choose',
    input: { type: 'column' },
  });
  project = applyChartCall(project, {
    name: 'axis.setFormat',
    input: { axis: 'y', format: '.2f' },
  });
  project = applyChartCall(project, {
    name: 'tooltip.set',
    input: { fields: [{ field: 'Visits', format: '.1f' }] },
  });
  expect(checkFigures('Values were 16.25 and 16.3', { project, computed: [] })).toEqual({
    ok: true,
  });
  project = applyChartCall(project, {
    name: 'labels.setFormat',
    input: { format: '.0f', prefix: '$', suffix: ' visits' },
  });
  expect(checkFigures('Values were 16.25, 16.3 and $16 visits', { project, computed: [] })).toEqual(
    { ok: true },
  );
});

it.each([
  {
    text: 'forecast999',
    row: { Month: 'A', Visits: 2 },
    computed: [
      { columns: ['forecast999'], rows: [{ forecast999: 2 }], totalRows: 1, truncated: false },
    ],
    figure: '999',
  },
  { text: '2025', row: { Month: 'A', Visits: 2, '2025': 2 }, computed: [], figure: '2025' },
  {
    text: 'abc2025 target',
    row: { Month: 'A', Visits: 2, '2025 target': 2 },
    computed: [],
    figure: '2025',
  },
])(
  '[17] does not exempt aliases, numeric names or name substrings: $text',
  ({ text, row, computed, figure }) => {
    expect(checkFigures(text, { project: withRows([row]), computed })).toEqual(refused(figure));
  },
);

it('[18] exempts whole category values, but not substrings', () => {
  const project = withRows([{ Month: 'District 999', Visits: 2 }]);
  expect(checkFigures('District 999 increased', { project, computed: [] })).toEqual({ ok: true });
  expect(checkFigures('NewDistrict 999 increased', { project, computed: [] })).toEqual(
    refused('999'),
  );
});

it('[20] tells the model how to support a refused figure', () => {
  expect(
    checkFigures('999', { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] }),
  ).toEqual(refused('999'));
});

it.each([
  { name: 'axis.setTitle', input: { axis: 'y', title: '999 visits' } },
  { name: 'tableColumn.setHeading', input: { ref: 'column:Visits:0', heading: '999 visits' } },
  {
    name: 'tooltip.set',
    input: { fields: [{ field: 'Visits' }, { field: 'Month', title: '999 visits' }] },
  },
  { name: `${documentArea}.rename`, input: { title: '999 visits' } },
] satisfies OperationCall[])('[21] checks prose in $name', (call) => {
  expect(
    checkDraftingCall(call, { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] }),
  ).toEqual(refused('999'));
});

it.each(['source', 'byline'])('[21] keeps %s citations out of figure checking', (key) => {
  expect(
    checkDraftingCall(
      { name: 'text.set', input: { key, text: 'Source 999' } },
      { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] },
    ),
  ).toEqual({ ok: true });
});

it.each(['2019-2023', 'COVID-2023'])(
  '[12] reports an unsigned unsupported figure in %s',
  (text) => {
    expect(
      checkFigures(text, { project: withRows([{ Month: 'A', Visits: 2019 }]), computed: [] }),
    ).toEqual(refused('2023'));
  },
);

it('[9,14] counts text without assigning fractional source precision', () => {
  const project = withRows([
    { Month: 'A', Visits: 1.25 },
    { Month: 'B', Visits: 2.25 },
  ]);
  const computed = computeRows(
    project,
    {
      transforms: [
        {
          aggregate: [
            { op: 'count', field: 'Month', as: 'count' },
            { op: 'distinct', field: 'Month', as: 'distinct' },
          ],
          groupby: [],
        },
      ],
    },
    { sendRows: true },
  );
  expect(computed).toEqual({
    columns: ['count', 'distinct'],
    rows: [{ count: 2, distinct: 2 }],
    totalRows: 1,
    truncated: false,
  });
  expect(checkFigures('Count was 2', { project, computed: [computed] })).toEqual({ ok: true });
});

it('[1] keeps aggregate grouping columns in authored order', () => {
  expect(
    computeRows(
      withRows([{ Month: 'A', Visits: 2, Sector: 'X' }]),
      {
        transforms: [
          {
            aggregate: [{ op: 'sum', field: 'Visits', as: 'total' }],
            groupby: ['Sector', 'Month'],
          },
        ],
      },
      { sendRows: true },
    ),
  ).toEqual({
    columns: ['Sector', 'Month', 'total'],
    rows: [{ Sector: 'X', Month: 'A', total: 2 }],
    totalRows: 1,
    truncated: false,
    sources: { total: 'Visits' },
  });
});

it('[18] accepts a digit-only text cell without exempting digit-only column names', () => {
  const project = applyChartCall(withRows([{ Month: '2025', Visits: 2 }]), {
    name: 'data.setColumnType',
    input: { column: 'Month', type: 'text' },
  });
  expect(checkFigures('2025', { project, computed: [] })).toEqual({ ok: true });
});

it('[23] quotes the display precision reached through axis.setFormat', () => {
  const project = formattedVisits();
  expect(checkFigures('Visits were 16.3', { project, computed: [] })).toEqual({ ok: true });
});
