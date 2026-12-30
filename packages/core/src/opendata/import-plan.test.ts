/** Exercises review and one-step acceptance with the same chart operations. */
import { expect, it, vi } from 'vitest';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { sequentialIds } from '../../test/generate/ids';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { withoutBundledGeometry } from '../geography/reference';
import { tableFromCells } from '../import/table';
import { pendingTableProject } from '../new-chart';
import { applyOperations } from '../operations/apply';
import { applied, LINKEDIN, moveNote, PORTRAIT } from '../operations/social-layout.test-support';
import type { StudioProject } from '../project';
import { chartOf } from '../spec-kind';
import { type ImportCall, planImport } from './import-plan';

const context = { now: () => 0, newId: () => 'id' };
const origin: ImportCall['input']['origin'] = {
  kind: 'opendata',
  title: 'Income',
  datasets: ['census/median-household-income'],
  sql: 'SELECT * FROM "census/median-household-income"',
  params: [],
  retrievedAt: '2026-12-02T09:30:00Z',
  url: 'https://tryopendata.ai/datasets/census/median-household-income',
};
const credit = { text: 'Census', href: origin.url };
function proposal(cells: Parameters<typeof tableFromCells>[0], keepExtra?: string[]): ImportCall {
  const imported = tableFromCells(cells, sequentialIds());
  return {
    name: 'data.importOpenData',
    input: { imported, mapping: {}, keepExtra, origin, credit },
  };
}

const income = 'median_household_income';
const states = [
  ['Massachusetts', 104828],
  ['New Jersey', 104294],
  ['Maryland', 102905],
  ['Hawaii', 100745],
  ['California', 100149],
] as const;
const headings = ['state_name', income];
const series = proposal(
  [
    [...headings, 'year'],
    ...states.flatMap(([name, amount]) =>
      [2022, 2023, 2024].map((year) => [name, amount + year - 2024, year]),
    ),
  ],
  ['year'],
);
const table = { name: 'chartType.choose', input: { type: 'table' } };
const line = {
  name: 'chartType.choose' as const,
  input: {
    type: 'line',
    assignment: { labels: ['year'], values: [income], groupBy: ['state_name'] },
  },
};
const note = 'Removes the note “Highest”';
const titles = ['Keeps the title', 'Keeps the subtitle'];
const repeats = '5 categories repeat.';

function bars(extra = false) {
  const rows = states.map(([state_name, amount]) => ({
    state_name,
    [income]: amount,
    ...(extra && { Rank: 'Top five' }),
  }));
  return applied(pastedProject(dataTable(rows)), [
    {
      name: 'chartType.choose',
      input: { type: 'bar', assignment: { labels: ['state_name'], values: [income] } },
    },
    { name: 'text.set', input: { key: 'title', text: 'Income' } },
    { name: 'text.set', input: { key: 'subtitle', text: 'Five states' } },
    { name: 'labels.setFormat', input: { prefix: '$' } },
    {
      name: 'annotation.add',
      input: { draft: { kind: 'text', x: '104828', y: 'Massachusetts', text: 'Highest' } },
    },
  ]);
}

function review(
  project: StudioProject,
  call: ImportCall,
  trend = false,
  commitNotices: Partial<Record<string, string>> = {},
  dateField?: string,
) {
  const source = call.input.imported.rows.map((row) =>
    dateField && row[dateField] != null ? { ...row, [dateField]: String(row[dateField]) } : row,
  );
  const snapshot = structuredClone(project);
  const plan = planImport(project, call, context, { trend });
  expect(project).toEqual(snapshot);
  for (const option of plan.options) {
    const commit = applyOperations(project, option.calls, context, 'Use OpenData data');
    expect(commit).toEqual({
      ok: true,
      label: 'Use OpenData data',
      project: option.project,
      notice: commitNotices[option.route],
    });
    expect(option.project.dataOrigin).toEqual(call.input.origin);
    expect(option.project.source).toEqual(source);
  }
  return { ...plan, options: plan.options.map(({ project: _preview, ...choice }) => choice) };
}

const switchNotice = `${note}.`;
const barLoss = [note, 'Removes the value labels'];
const asTable = {
  route: 'table',
  keeps: titles,
  removes: true,
  notices: [],
  changes: [...barLoss, 'Removes the axes'],
};
const asLine = {
  route: 'line',
  keeps: titles,
  removes: true,
  notices: [switchNotice],
  changes: [...barLoss, 'Adds series colors', 'Changes the axes'],
};

it('turns I2 into fifteen observations with explicit series and reviews the lost note', () => {
  const project = bars();
  const plan = planImport(project, series, context);
  expect(review(project, series, false, { line: switchNotice })).toEqual({
    refusal: repeats,
    options: [
      { ...asLine, calls: [table, series, line] },
      { ...asTable, calls: [table, series] },
    ],
  });
  const chart = chartOf(plan.options[0].project.spec);
  expect({
    rows: chart?.data,
    encoding: chart?.encoding,
    chrome: chart?.chrome,
    notes: chart?.annotations,
    labels: chart?.labels,
  }).toEqual({
    rows: series.input.imported.rows,
    encoding: {
      key: { field: '_rowId', type: 'nominal' },
      x: { field: 'year', type: 'ordinal' },
      y: { field: income, type: 'quantitative' },
      color: { field: 'state_name', type: 'nominal' },
    },
    chrome: { title: 'Income', subtitle: 'Five states', source: credit },
    notes: undefined,
    labels: undefined,
  });
});

it('keeps both switch and replacement notices after resetting exactly the lost sizes', () => {
  const project = applied(bars(true), [
    { name: 'data.setColumnHidden', input: { column: 'Rank', hidden: true } },
    moveNote(PORTRAIT, 'phase-3-id', 3, 4),
    moveNote(LINKEDIN, 'phase-3-id', 2, 6),
  ]);
  const resets = [PORTRAIT, LINKEDIN].map((target) => ({
    name: 'social.reset',
    input: { targetId: target.id, field: 'note', annotationId: 'phase-3-id' },
  }));
  const missing = 'Rank was not in the new data and was removed.';
  const sizes = [
    'Removes the position of the note “Highest” on “Instagram portrait”',
    'Removes the position of the note “Highest” on “LinkedIn landscape”',
  ];
  const calls = [...resets, table, series];
  expect(review(project, series, false, { line: switchNotice, table: missing })).toEqual({
    refusal: repeats,
    options: [
      {
        ...asLine,
        calls: [...calls, line],
        notices: [missing, switchNotice],
        changes: [...asLine.changes, ...sizes],
      },
      { ...asTable, calls, notices: [missing], changes: [...asTable.changes, ...sizes] },
    ],
  });
});

const pending = pendingTableProject('Income');
function direct(call: ImportCall, notices: string[] = []) {
  return {
    route: 'direct',
    calls: [call],
    keeps: ['Keeps the title'],
    changes: [],
    removes: false,
    notices,
  };
}

it('offers only the direct edit when the bars still fit', () => {
  const call = proposal([headings, ...states]);
  const keeps = [...titles, 'Keeps the note “Highest”', 'Keeps the value labels', 'Keeps the axes'];
  expect(review(bars(), call)).toEqual({ options: [{ ...direct(call), keeps }] });
});

it('offers only a table for repeated bars without a time column', () => {
  const call = proposal([headings, ...states, ...states]);
  expect(review(bars(), call)).toEqual({
    refusal: repeats,
    options: [{ ...asTable, calls: [table, call] }],
  });
});

const columns = ['state_name', income, 'year'];
const start = ['Ohio', 10, 2022];
const end = ['Ohio', 20, 2024];
const years = [
  ['state_name', 'year'],
  ['Ohio', 2023],
  ['Ohio', 2024],
];
const extra = (key: string, a: string | number, b: string | number) => [
  [...columns, key],
  [...start, a],
  [...end, b],
];
it.each([
  ['one period', [columns, start, ['Texas', 2, 2022]]],
  ['one period per group', [columns, start, ['Texas', 2, 2023]]],
  ['only numeric years', years],
  ['two measures', extra('Cost', 3, 5)],
  ['two groupings', extra('Region', 'East', 'East')],
  ['two dates', extra('Date', '2022-05-01', '2024-05-01')],
  ['unreadable years', [columns, start, ['Ohio', 5, 'recent']]],
  ['a blank year', [columns, start, ['Ohio', 5, null]]],
  ['a blank measure', [columns, start, ['Ohio', null, 2023]]],
  [
    'no group',
    [
      [income, 'year'],
      [10, 2022],
      [30, 2023],
    ],
  ],
] as const)('declines to infer a trend with %s', (_reason, cells) => {
  const call = proposal(cells);
  expect(review(pending, call, true)).toEqual({ options: [direct(call)] });
});

it('flags duplicate periods instead of joining or combining them', () => {
  const call = proposal([columns, start, end, start]);
  expect(review(pending, call, true)).toEqual({
    options: [
      direct(call, [
        'More than one row has the same state_name and year. Choose a different grouping for a line chart.',
      ]),
    ],
  });
});

it('keeps a compatible table first and flags gaps and single points on the requested line', () => {
  const call = proposal([columns, start, end, ['Ohio', 7, null], ['Texas', 5, 2024]]);
  expect(review(pending, call, true, undefined, 'year')).toEqual({
    options: [
      direct(call),
      {
        route: 'line',
        calls: [table, call, line],
        keeps: ['Keeps the title'],
        changes: ['Adds series colors', 'Adds axes'],
        removes: false,
        notices: [
          'Some rows have no usable year or median_household_income.',
          'Texas has only one observation.',
          'Ohio is missing 2023.',
        ],
      },
    ],
  });
});

const mapCall = proposal([
  ['State', 'Rate'],
  ['Texas', 2],
  ['TX', 4],
]);
it('includes the map replacement warning from attached boundaries', () => {
  const notices = [
    'Texas and TX match Texas. A region needs one row to show a value. Review Match in Refine.',
  ];
  expect(review(choroplethProject(), mapCall)).toEqual({
    options: [{ ...direct(mapCall, notices), keeps: ['Keeps the colors'] }],
  });
});

it('requires the map boundaries before reviewing any option', () => {
  expect(review(withoutBundledGeometry(choroplethProject()), mapCall)).toEqual({
    options: [],
    refusal: 'The US states boundaries are not loaded, so this change cannot run. Try again.',
  });
});

it('keeps an existing grouped trend without offering a redundant rebuild', () => {
  const call = proposal([columns, start, end]);
  const chart = applied(pending, [call, line]);
  expect(review(chart, call, true, undefined, 'year')).toEqual({
    options: [
      {
        ...direct(call, ['Ohio is missing 2023.']),
        keeps: ['Keeps the title', 'Keeps the colors', 'Keeps the axes'],
      },
    ],
  });
});

it('returns the input refusal without a partial option', () => {
  const call = proposal([headings, ...states]);
  call.input.credit = { ...credit, text: '' };
  expect(review(bars(), call)).toEqual({
    options: [],
    refusal: '“credit.text” must be non-empty text.',
  });
});

it('stops on an unexpected failure and logs only its class', () => {
  using log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const call = proposal([headings, ...states]);
  Object.defineProperty(call.input, 'credit', {
    get() {
      throw new RangeError('private');
    },
  });
  expect(planImport(bars(), call, context)).toEqual({
    options: [],
    refusal:
      "That change didn't work. Your chart is unchanged. If it keeps failing, download the project, then reload.",
  });
  expect(log.mock.calls).toEqual([['RangeError']]);
});

it('flags a date present in another group inside the span of the line', () => {
  const call = proposal([
    ['state_name', income, 'Date'],
    ['Ohio', 0, '2024-01-01'],
    ['Ohio', 1, '2024-03-01'],
    ['Texas', 4, '2024-02-01'],
    ['Texas', 3, '2024-03-01'],
  ]);
  const assignment = { ...line.input.assignment, labels: ['Date'] };
  const calls = [table, call, { name: 'chartType.choose', input: { type: 'line', assignment } }];
  expect(review(pending, call, true)).toEqual({
    options: [
      direct(call),
      {
        route: 'line',
        calls,
        keeps: ['Keeps the title'],
        changes: ['Adds series colors', 'Adds axes'],
        removes: false,
        notices: ['Ohio is missing 2024-02-01.'],
      },
    ],
  });
});

it('plots elapsed time against years and reports table settings lost only on conversion', () => {
  const call = proposal([
    ['Runner', 'Time', 'Year'],
    ['A', 35, 2023],
    ['A', 41, 2024],
  ]);
  const project = applied(pending, [
    call,
    { name: 'table.setTotalRow', input: { show: true } },
    { name: 'table.setSort', input: { column: 'Time', direction: 'desc' } },
  ]);
  const assignment = { labels: ['Year'], values: ['Time'], groupBy: ['Runner'] };
  expect(review(project, call, true, undefined, 'Year')).toEqual({
    options: [
      {
        ...direct(call),
        keeps: ['Keeps the title', 'Keeps the total row', 'Keeps the sort by Time'],
      },
      {
        route: 'line',
        calls: [table, call, { name: 'chartType.choose', input: { type: 'line', assignment } }],
        keeps: ['Keeps the title'],
        changes: [
          'Adds series colors',
          'Adds axes',
          'Removes the total row',
          'Removes the sort by Time',
        ],
        removes: true,
        notices: [],
      },
    ],
  });
});

it('warns when the new states leave a saved note off the chart', () => {
  const call = proposal([headings, ...states.slice(1)]);
  expect(review(bars(), call)).toEqual({
    options: [
      {
        ...direct(call),
        keeps: [...titles, 'Keeps the value labels', 'Keeps the axes'],
        changes: ['The note “Highest” will be off the chart.'],
      },
    ],
  });
});
