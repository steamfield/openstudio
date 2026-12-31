/** Destination-row and missing-axis cases for safe switching. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { branchVisits } from '../../test/generate/branch-visits';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { applyOperation } from '../operations/apply';
import type { OperationCall } from '../operations/types';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
  updateSpec,
} from '../project';
import { categoryOrderOf } from '../refine/category-order';
import { chartOf } from '../spec-kind';
import { carryOver } from './carry-over';

let nextId = 0;

/** The shared apply with note-1, note-2 and on as new ids, returning the project. */
function apply(project: StudioProject, call: OperationCall, notice?: string): StudioProject {
  const edit = applyOk(project, call.name, call.input, { newId: () => `note-${++nextId}` });
  expect(edit.notice).toBe(notice);
  return edit.project;
}

function note(
  project: StudioProject,
  kind: 'text' | 'refline',
  x: string,
  y: string,
  text: string,
): StudioProject {
  return apply(project, {
    name: 'annotation.add',
    input: { draft: { kind, axis: 'y', x, y, text } },
  });
}

function chart(project: StudioProject) {
  const result = chartOf(project.spec);
  if (!result) throw new Error('Expected chart');
  return result;
}

function line(): StudioProject {
  const table = pastedProject(
    dataTable([
      { date: '2019-01-01', company: 'A', alternate: 'A', value: '100' },
      { date: '2020-01-01', company: 'B', alternate: 'B', value: '200' },
      { date: '2021-01-01', company: 'C', alternate: 'D', value: '300' },
    ]),
  );
  return apply(table, {
    name: 'chartType.choose',
    input: {
      type: 'line',
      assignment: { labels: ['date'], values: ['value'], groupBy: ['company'] },
    },
  });
}

// Inference needs the original channels before the gallery assigns fields.
const previous: ChartSpec = {
  mark: 'line',
  data: dataTable([
    { label: 1, value: 10, series: 'A' },
    { label: 2, value: 20, series: 'B' },
  ]).rows,
  encoding: {
    x: { field: 'label', type: 'ordinal' },
    y: { field: 'value', type: 'quantitative' },
    color: {
      field: 'series',
      type: 'nominal',
      scale: { domain: ['A', 'B'], range: ['#ff0000', '#00ff00'] },
    },
  },
  annotations: [
    { id: 'inside', type: 'text', x: '1', y: 10, text: 'Inside' },
    { id: 'category', type: 'refline', x: '2' },
    { id: 'value', type: 'refline', y: 20 },
    { id: 'range', type: 'range', x1: '1', x2: '2' },
  ],
};

describe('safe switching', () => {
  it('a text note on 2019 and a refline at y=100 survive Line → Stacked area', () => {
    let project = note(line(), 'text', '2019-01-01', '100', 'First');
    project = note(project, 'refline', '', '100', 'Threshold');
    const annotations = chart(project).annotations;
    const next = apply(project, { name: 'chartType.choose', input: { type: 'stacked-area' } });
    expect(chart(next).annotations).toEqual(annotations);
  });

  it('Line → Pie drops all notes and keeps chrome and a11y', () => {
    let project = note(line(), 'text', '2019-01-01', '100', 'First');
    project = apply(project, { name: 'text.set', input: { key: 'title', text: 'Sales' } });
    project = updateSpec(project, { ...chart(project), a11y: { description: 'Sales over time' } });
    const previous = chart(project);
    const next = chart(
      apply(
        project,
        {
          name: 'chartType.choose',
          input: { type: 'pie', assignment: { labels: ['company'], values: ['value'] } },
        },
        'Removes the note “First”.',
      ),
    );
    expect(next.annotations ?? []).toEqual([]);
    expect(next.chrome).toEqual(previous.chrome);
    expect(next.a11y).toEqual(previous.a11y);
  });

  it('keeps temporal notes inside and outside the new data range', () => {
    let project = note(line(), 'text', '2019-01-01', '100', 'Inside');
    project = note(project, 'text', '2018-01-01', '100', 'Outside');
    const notes = chart(project).annotations;
    const next = chart(
      apply(project, { name: 'chartType.choose', input: { type: 'stacked-area' } }),
    );
    expect(next.annotations).toEqual(notes);
  });

  it('series colors set on Line carry to Stacked area', () => {
    let project = apply(line(), {
      name: 'colors.setSeriesColor',
      input: { ref: 'series:A', color: '#ff0000' },
    });
    project = apply(project, {
      name: 'colors.setSeriesColor',
      input: { ref: 'series:B', color: '#00ff00' },
    });
    const color = chart(project).encoding.color;
    if (!color || !('field' in color)) throw new Error('Expected series color');
    const nextColor = chart(
      apply(project, { name: 'chartType.choose', input: { type: 'stacked-area' } }),
    ).encoding.color;
    expect(nextColor && 'field' in nextColor && nextColor.scale).toEqual(color.scale);
  });

  it('only series color pairs shared by the new Group by field carry', () => {
    let project = apply(line(), {
      name: 'colors.setSeriesColor',
      input: { ref: 'series:A', color: '#ff0000' },
    });
    project = apply(project, {
      name: 'colors.setSeriesColor',
      input: { ref: 'series:B', color: '#00ff00' },
    });
    project = apply(project, {
      name: 'colors.setSeriesColor',
      input: { ref: 'series:C', color: '#0000ff' },
    });
    const next = chart(
      apply(project, {
        name: 'chartType.choose',
        input: {
          type: 'stacked-area',
          assignment: { labels: ['date'], values: ['value'], groupBy: ['alternate'] },
        },
      }),
    );
    const color = next.encoding.color;
    expect(color && 'field' in color && color.scale).toEqual({
      domain: ['A', 'B'],
      range: ['#ff0000', '#00ff00'],
    });
  });
});

describe('one authored color', () => {
  const RED = '#b3412c';
  const yearly = pastedProject(
    dataTable([
      { Year: '2023-01-01', Riders: 10 },
      { Year: '2024-01-01', Riders: 20 },
      { Year: '2025-01-01', Riders: 30 },
    ]),
  );
  const choose = (project: StudioProject, type: string) =>
    apply(project, { name: 'chartType.choose', input: { type } });
  const paint = (project: StudioProject) => {
    const { mark } = chart(project);
    if (typeof mark === 'string') return {};
    return { fill: mark.fill, stroke: mark.stroke };
  };

  it.each([
    ['line', { fill: undefined, stroke: RED }],
    ['area', { fill: RED, stroke: RED }],
  ])('chosen on Column is kept by %s and comes back to Column', (type, expected) => {
    const painted = apply(choose(yearly, 'column'), {
      name: 'colors.setSingleColor',
      input: { color: RED },
    });
    const switched = choose(painted, type);
    expect(paint(switched)).toEqual(expected);
    expect(paint(choose(switched, 'column'))).toEqual({ fill: RED, stroke: undefined });
  });

  it('left automatic stays automatic', () => {
    expect(paint(choose(choose(yearly, 'column'), 'line'))).toEqual({});
  });
});

describe('categorical anchors', () => {
  it('drops a note on a category that Bar Labels lack while keeping one on a present category', () => {
    const table = pastedProject(
      dataTable([
        { region: 'West', area: 'West', value: '100' },
        { region: 'East', area: 'North', value: '200' },
      ]),
    );
    let project = apply(table, {
      name: 'chartType.choose',
      input: { type: 'lollipop', assignment: { labels: ['region'], values: ['value'] } },
    });
    project = apply(project, {
      name: 'annotation.add',
      input: { draft: { kind: 'refline', axis: 'y', x: '', y: 'West', text: 'Present' } },
    });
    project = apply(project, {
      name: 'annotation.add',
      input: { draft: { kind: 'refline', axis: 'y', x: '', y: 'East', text: 'Missing' } },
    });
    const [present] = chart(project).annotations ?? [];
    const next = chart(
      apply(
        project,
        {
          name: 'chartType.choose',
          input: { type: 'bar', assignment: { labels: ['area'], values: ['value'] } },
        },
        'Removes the note “Missing”.',
      ),
    );
    expect(next.annotations).toEqual([present]);
  });
});

it('keeps a target above every observation through Group by and a type change', () => {
  const start = note(line(), 'refline', '', '400', 'Target');
  const ranged = applyOk(start, 'axis.setRange', { axis: 'y', min: 0, max: 450 });
  expect(ranged.label).toBe('Set the vertical axis range to 0 to 450');
  const grouped = applyOk(ranged.project, 'columns.set', {
    role: 'groupBy',
    columns: ['alternate'],
  });
  const columns = applyOk(grouped.project, 'chartType.choose', { type: 'stacked-column' });
  for (const [edit, label] of [
    [grouped, 'Group by alternate'],
    [columns, 'Change chart type to Stacked column'],
  ] as const) {
    expect(edit.label).toBe(label);
    expect(edit.notice).toBeUndefined();
    expect(chart(edit.project).annotations).toEqual(chart(start).annotations);
    expect(chart(edit.project).encoding.y?.scale).toMatchObject({ domainMin: 0, domainMax: 450 });
  }
});

describe('anchor and scale near misses', () => {
  it('keeps a quantitative anchor above every value alongside an in-range one', () => {
    let project = note(line(), 'refline', '', '100', 'Inside');
    project = note(project, 'refline', '', '400', 'Outside');
    const notes = chart(project).annotations;
    const next = chart(
      apply(project, { name: 'chartType.choose', input: { type: 'stacked-area' } }),
    );
    expect(next.annotations).toEqual(notes);
  });

  it('keeps a range when the second endpoint exceeds the data maximum', () => {
    const project = line();
    const original = chart(project);
    const inside = { id: 'inside-range', type: 'range' as const, y1: 100, y2: 200 };
    const outside = { id: 'outside-range', type: 'range' as const, y1: 100, y2: 400 };
    const saved = parseProject(
      serializeProject(updateSpec(project, { ...original, annotations: [inside, outside] })),
    );
    const next = chart(apply(saved, { name: 'chartType.choose', input: { type: 'stacked-area' } }));
    expect(next.annotations).toEqual([inside, outside]);
  });

  it('leaves an existing destination color scale intact', () => {
    const previous = apply(line(), {
      name: 'colors.setSeriesColor',
      input: { ref: 'series:A', color: '#ff0000' },
    });
    const destination = apply(line(), {
      name: 'colors.setSeriesColor',
      input: { ref: 'series:A', color: '#0000ff' },
    });
    const expected = chart(destination).encoding.color;
    if (!expected || !('field' in expected)) throw new Error('Expected series color');
    const result = chartOf(carryOver(previous.spec, destination.spec));
    if (!result) throw new Error('Expected chart');
    const color = result.encoding.color;
    expect(color && 'field' in color && color.scale).toEqual(expected.scale);
  });
});

describe('switching preserves descriptions and tooltip fields', () => {
  it('keeps a top-level description on Line to Stacked area', () => {
    const start = line();
    const authored = updateSpec(start, { ...chart(start), description: 'Alt' });
    expect(
      chart(apply(authored, { name: 'chartType.choose', input: { type: 'stacked-area' } }))
        .description,
    ).toBe('Alt');
  });
  it('keeps year and revenue tooltip channels through Line to Stacked area', () => {
    const start = refineProject('line');
    const spec = structuredClone(chart(start));
    spec.encoding.tooltip = [
      { field: 'year', type: 'temporal' },
      { field: 'revenue', type: 'quantitative' },
    ];
    expect(
      chart(
        apply(
          updateSpec(start, spec),
          {
            name: 'chartType.choose',
            input: { type: 'stacked-area' },
          },
          'Removes the line style for Other.',
        ),
      ).encoding.tooltip,
    ).toEqual([
      { field: 'year', type: 'temporal' },
      { field: 'revenue', type: 'quantitative' },
    ]);
  });
  it('keeps tooltip channels in order and drops only absent columns', () => {
    const start = line();
    const spec = structuredClone(chart(start));
    spec.encoding.tooltip = [
      { field: 'date', type: 'temporal' },
      { field: 'gone', type: 'nominal' },
      { field: 'value', type: 'quantitative', title: 'Amount' },
    ];
    const next = chart(
      apply(
        updateSpec(start, spec),
        { name: 'chartType.choose', input: { type: 'stacked-area' } },
        'Removes the tooltip field gone.',
      ),
    );
    expect(next.encoding.tooltip).toEqual([
      { field: 'date', type: 'temporal' },
      { field: 'value', type: 'quantitative', title: 'Amount' },
    ]);
  });
  it('retains tooltip fields produced by an authored chart transform', () => {
    const start = line();
    const spec = structuredClone(chart(start));
    spec.transform = [{ calculate: { op: '*', field: 'value', value: 2 }, as: 'average' }];
    spec.encoding.tooltip = { field: 'average', type: 'quantitative' };
    const next = chart(
      apply(updateSpec(start, spec), { name: 'chartType.choose', input: { type: 'stacked-area' } }),
    );
    expect(next.encoding.tooltip).toEqual([{ field: 'average', type: 'quantitative' }]);
  });
});

describe('document settings follow what the new type offers', () => {
  const context = { now: () => 0, newId: () => 'unused' };
  function choose(project: StudioProject, type: string) {
    const result = applyOperation(project, { name: 'chartType.choose', input: { type } }, context);
    if (!result.ok) throw new Error(result.message);
    return result;
  }
  const { seriesStyles: _styles, endpointLabels: _labels, ...shared } = revenueSpec;
  const encoding = revenueSpec.encoding;

  it('Line to Grouped column keeps layout and drops line styles, and Line again draws without them', () => {
    const columns = choose(newProject(revenueSpec), 'grouped-column');
    expect(columns.label).toBe('Change chart type to Grouped column');
    expect(columns.notice).toBe(
      'Removes line styles for Amazon, Apple and Alphabet. Removes end labels.',
    );
    expect(columns.project.spec).toEqual({
      ...shared,
      mark: 'bar',
      encoding: { ...encoding, y: { ...encoding.y, stack: null } },
    });
    const lines = choose(columns.project, 'line');
    expect(lines.label).toBe('Change chart type to Line');
    expect(lines.project.spec).toEqual(shared);
  });

  it('Line to Stacked area keeps end labels and an authored responsive rule but not line styles', () => {
    const responsive = { preserveEnd: false, labelSummary: false };
    const area = choose(newProject({ ...revenueSpec, responsive }), 'stacked-area');
    expect(area.label).toBe('Change chart type to Stacked area');
    expect(area.notice).toBe('Removes line styles for Amazon, Apple and Alphabet.');
    const { chromeLayout, endpointLabels, seriesStyles } = chart(area.project);
    expect({
      chromeLayout,
      responsive: chart(area.project).responsive,
      endpointLabels,
      seriesStyles,
    }).toEqual({
      chromeLayout: 'grow',
      responsive,
      endpointLabels: { format: '$,.0f' },
      seriesStyles: undefined,
    });
  });

  it('Line to Line with a new Group by keeps styles only for series still drawn', () => {
    const table = pastedProject(
      dataTable([
        { date: '2019-01-01', company: 'A', alternate: 'A', value: '100' },
        { date: '2020-01-01', company: 'B', alternate: 'D', value: '200' },
      ]),
    );
    const project = apply(table, {
      name: 'chartType.choose',
      input: {
        type: 'line',
        assignment: { labels: ['date'], values: ['value'], groupBy: ['company'] },
      },
    });
    const styled = updateSpec(project, {
      ...chart(project),
      seriesStyles: { A: { lineStyle: 'dashed' }, B: { lineStyle: 'dotted' } },
    });
    const next = apply(
      styled,
      {
        name: 'chartType.choose',
        input: {
          type: 'line',
          assignment: { labels: ['date'], values: ['value'], groupBy: ['alternate'] },
        },
      },
      'Removes the line style for B.',
    );
    expect(chart(next).seriesStyles).toEqual({ A: { lineStyle: 'dashed' } });
  });
});

it('fits anchors and color pairs to transformed rows without changing either input', () => {
  const next: ChartSpec = {
    ...previous,
    mark: 'area',
    encoding: {
      x: previous.encoding.x,
      y: previous.encoding.y,
      color: { field: 'series', type: 'nominal' },
    },
    annotations: undefined,
    transform: [{ filter: { field: 'label', equal: 1 } }],
  };
  const before = structuredClone({ previous, next });
  const carried = chartOf(carryOver(previous, next));
  expect(carried?.annotations).toEqual([previous.annotations?.[0], previous.annotations?.[2]]);
  expect(carried?.encoding.color).toEqual({
    field: 'series',
    type: 'nominal',
    scale: { domain: ['A'], range: ['#ff0000'] },
  });
  expect({ previous, next }).toEqual(before);
});

it('keeps only anchors on an axis the destination has', () => {
  // Inference needs the original channels before the gallery assigns fields.
  const next: ChartSpec = {
    mark: 'histogram',
    data: previous.data,
    encoding: { x: { field: 'value', type: 'quantitative' } },
  };
  const notes: ChartSpec['annotations'] = [
    { id: 'x', type: 'refline', x: 10 },
    { id: 'y', type: 'refline', y: 10 },
    { id: 'text', type: 'text', x: 10, y: 10, text: 'Missing Y' },
  ];
  expect(chartOf(carryOver({ ...previous, annotations: notes }, next))?.annotations).toEqual([
    notes[0],
  ]);
});

it('keeps numeric anchors including zero and rejects string anchors on number axes', () => {
  const next: ChartSpec = {
    ...previous,
    data: [
      { label: 1, value: '10' },
      { label: 2, value: '20' },
      { label: 3, value: null },
      { label: 4, value: '' },
      { label: 5, value: false },
    ],
  };
  const notes: ChartSpec['annotations'] = [
    { id: 'inside', type: 'refline', y: 15 },
    { id: 'outside', type: 'refline', y: 0 },
    { id: 'string-anchor', type: 'refline', y: '15' },
  ];
  expect(chartOf(carryOver({ ...previous, annotations: notes }, next))?.annotations).toEqual([
    notes[0],
    notes[1],
  ]);
});

it('ignores non-stringifiable category cells while retaining notes on present categories', () => {
  const next: ChartSpec = {
    ...previous,
    // CSV would turn these cell values into strings.
    data: [
      { label: { toString: 'West' }, value: 10 },
      { label: 'West', value: 20 },
    ],
  };
  const notes: ChartSpec['annotations'] = [
    { id: 'present', type: 'refline', x: 'West' },
    { id: 'missing', type: 'refline', x: 'East' },
  ];
  expect(chartOf(carryOver({ ...previous, annotations: notes }, next))?.annotations).toEqual([
    notes[0],
  ]);
});

it('ignores non-stringifiable color cells while copying matching scale pairs', () => {
  const next: ChartSpec = {
    ...previous,
    // CSV would turn these cell values into strings.
    data: [
      { label: 1, value: 10, series: { toString: 'A' } },
      { label: 2, value: 20, series: 'A' },
    ],
    encoding: {
      x: previous.encoding.x,
      y: previous.encoding.y,
      color: { field: 'series', type: 'nominal' },
    },
  };
  expect(chartOf(carryOver({ ...previous, annotations: undefined }, next))?.encoding.color).toEqual(
    {
      field: 'series',
      type: 'nominal',
      scale: { domain: ['A'], range: ['#ff0000'] },
    },
  );
});

it('turns the branch ranking, highlight and anchored note with the bars in either direction', () => {
  const project = branchVisits();
  const before = chart(project);
  const column = applyOk(project, 'chartType.choose', { type: 'column' });
  expect(column.label).toBe('Change chart type to Column');
  expect(column.notice).toBeUndefined();
  const rotated = chart(column.project);
  expect(rotated.encoding).toEqual({
    ...before.encoding,
    x: { ...before.encoding.y, sort: '-y' },
    y: before.encoding.x,
  });
  expect(categoryOrderOf(rotated, 'x')).toEqual(['Central', 'Valley', 'Hill', 'West', 'Lake']);
  expect(rotated.annotations).toEqual([
    { id: 'lead', type: 'text', x: 'Central', y: 8700, text: '2,000 ahead of Valley' },
  ]);
  const back = applyOk(column.project, 'chartType.choose', { type: 'bar' });
  expect(back.label).toBe('Change chart type to Bar');
  expect(back.notice).toBeUndefined();
  expect(chart(back.project)).toEqual(before);
});

it('does not attach an old callout to the same numbers in a different measure', () => {
  const before = chart(branchVisits());
  const rows = before.data.map((row) => ({ ...row, Renewals: row.Visits }));
  const result = chartOf(
    carryOver(before, {
      mark: 'bar',
      data: rows,
      encoding: {
        x: { field: 'Branch', type: 'nominal', sort: '-x' },
        y: { field: 'Renewals', type: 'quantitative' },
      },
    }),
  );
  expect(result?.annotations).toEqual([]);
  expect(result?.encoding).toEqual({
    x: { field: 'Branch', type: 'nominal' },
    y: { field: 'Renewals', type: 'quantitative' },
  });
});

it('omits a branch absent from the destination even when its value is still in range', () => {
  const before = chart(branchVisits());
  if (!before.encoding.x || !before.encoding.y) throw Error('Expected axes');
  const rows = before.data.map((row) => ({
    ...row,
    Branch: row.Branch === 'Central' ? 'North' : row.Branch,
  }));
  const result = chartOf(
    carryOver(before, {
      mark: 'bar',
      data: rows,
      encoding: { x: before.encoding.y, y: before.encoding.x },
    }),
  );
  expect(result?.annotations).toEqual([]);
  expect(result?.encoding).toEqual({
    x: { ...before.encoding.y, sort: '-y' },
    y: before.encoding.x,
  });
});

it('rotates reference lines and both range endpoints and keeps a manual branch order', () => {
  const before = chart(branchVisits());
  if (!before.encoding.y || !before.encoding.x) throw Error('Expected a category');
  const order = ['Valley', 'Lake', 'West', 'Hill', 'Central'];
  before.encoding.y.sort = order;
  before.annotations = [
    { type: 'refline', x: 5000, id: 'goal' },
    { type: 'range', x1: 3200, x2: 6700, id: 'band' },
  ];
  const rotated = chartOf(
    carryOver(before, {
      mark: 'bar',
      data: before.data,
      encoding: { x: before.encoding.y, y: before.encoding.x },
    }),
  );
  expect(rotated?.encoding.x?.sort).toEqual(order);
  expect(rotated?.annotations).toEqual([
    { type: 'refline', y: 5000, id: 'goal' },
    { type: 'range', y1: 3200, y2: 6700, id: 'band' },
  ]);
});

it('keeps a category condition across a bar rotation but drops it on a line', () => {
  const bars = applyOk(refineProject('bar'), 'colors.setSeriesColor', {
    ref: 'series:Acme',
    color: '#f80',
    preserveOthers: true,
  }).project;
  const columns = applyOk(bars, 'chartType.choose', { type: 'column' }).project;
  expect(chart(columns).encoding.color).toEqual({
    condition: [{ test: { field: 'company', equal: 'Acme' }, value: '#ff8800' }],
  });
  expect(chartOf(carryOver(bars.spec, refineProject('line').spec))?.encoding.color).toEqual({
    field: 'company',
    type: 'nominal',
  });
});
