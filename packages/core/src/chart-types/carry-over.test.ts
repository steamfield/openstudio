/** Safe chart-type switches preserve compatible settings. */
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { refineProject } from '../../test/fixtures/refine-projects';
import { newChartFromText } from '../new-chart';
import { applyOperation } from '../operations/apply';
import type { OperationCall } from '../operations/types';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
  updateSpec,
} from '../project';
import { chartOf } from '../spec-kind';
import { carryOver } from './carry-over';

let nextId = 0;
function apply(project: StudioProject, call: OperationCall): StudioProject {
  const result = applyOperation(project, call, { now: () => 0, newId: () => `note-${++nextId}` });
  if (!result.ok) throw new Error(`${call.name}: ${result.message}`);
  return result.project;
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
  const table = newChartFromText(
    'date,company,alternate,value\n2019-01-01,A,A,100\n2020-01-01,B,B,200\n2021-01-01,C,D,300',
  );
  return apply(table, {
    name: 'chartType.choose',
    input: {
      type: 'line',
      assignment: { labels: ['date'], values: ['value'], groupBy: ['company'] },
    },
  });
}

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
      apply(project, {
        name: 'chartType.choose',
        input: { type: 'pie', assignment: { labels: ['company'], values: ['value'] } },
      }),
    );
    expect(next.annotations ?? []).toEqual([]);
    expect(next.chrome).toEqual(previous.chrome);
    expect(next.a11y).toEqual(previous.a11y);
  });

  it('drops temporal notes outside the new range and keeps notes inside', () => {
    let project = note(line(), 'text', '2019-01-01', '100', 'Inside');
    project = note(project, 'text', '2018-01-01', '100', 'Outside');
    const [inside] = chart(project).annotations ?? [];
    const next = chart(
      apply(project, { name: 'chartType.choose', input: { type: 'stacked-area' } }),
    );
    expect(next.annotations).toEqual([inside]);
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

describe('categorical anchors', () => {
  it('drops a note on a category that Bar Labels lack while keeping one on a present category', () => {
    const table = newChartFromText('region,area,value\nWest,West,100\nEast,North,200');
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
      apply(project, {
        name: 'chartType.choose',
        input: { type: 'bar', assignment: { labels: ['area'], values: ['value'] } },
      }),
    );
    expect(next.annotations).toEqual([present]);
  });
});

describe('anchor and scale near misses', () => {
  it('drops an out-of-range quantitative anchor while keeping an in-range one', () => {
    let project = note(line(), 'refline', '', '100', 'Inside');
    project = note(project, 'refline', '', '400', 'Outside');
    const [inside] = chart(project).annotations ?? [];
    const next = chart(
      apply(project, { name: 'chartType.choose', input: { type: 'stacked-area' } }),
    );
    expect(next.annotations).toEqual([inside]);
  });

  it('drops a range when its second endpoint is outside the new axis', () => {
    const project = line();
    const original = chart(project);
    const inside = { id: 'inside-range', type: 'range' as const, y1: 100, y2: 200 };
    const outside = { id: 'outside-range', type: 'range' as const, y1: 100, y2: 400 };
    const saved = parseProject(
      serializeProject(updateSpec(project, { ...original, annotations: [inside, outside] })),
    );
    const next = chart(apply(saved, { name: 'chartType.choose', input: { type: 'stacked-area' } }));
    expect(next.annotations).toEqual([inside]);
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
        apply(updateSpec(start, spec), {
          name: 'chartType.choose',
          input: { type: 'stacked-area' },
        }),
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
      apply(updateSpec(start, spec), { name: 'chartType.choose', input: { type: 'stacked-area' } }),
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
    const table = newChartFromText(
      'date,company,alternate,value\n2019-01-01,A,A,100\n2020-01-01,B,D,200',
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
    const next = apply(styled, {
      name: 'chartType.choose',
      input: {
        type: 'line',
        assignment: { labels: ['date'], values: ['value'], groupBy: ['alternate'] },
      },
    });
    expect(chart(next).seriesStyles).toEqual({ A: { lineStyle: 'dashed' } });
  });
});
