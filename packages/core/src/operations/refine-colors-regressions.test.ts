/** Color transitions through the operation interface. */
import { describe, expect, it } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { deriveChartType } from '../chart-type';
import { newChartFromText } from '../new-chart';
import { updateSpec } from '../project';
import { COLOR_CONTROLS } from '../refine/color-controls';
import { LEGEND_LABEL_CONTROLS } from '../refine/legend-label-controls';
import { chartOf } from '../spec-kind';
import { operations } from './registry';

function temporalColumn() {
  const result = run(
    newChartFromText('date,value\n2023-01-01,20\n2024-01-01,30'),
    'chartType.choose',
    {
      type: 'column',
      assignment: { labels: ['date'], values: ['value'] },
    },
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

describe('color transitions', () => {
  it.each([
    ['colors.setPalette', { scheme: 'blue' }],
    ['colors.setSingleColor', { color: '#abcdef' }],
    ['colors.setHighlight', { values: ['Acme'] }],
    ['legend.setPosition', { position: 'top' }],
    ['legend.setShown', { choice: 'off' }],
  ] as const)('reads back the parsed input for %s', (name, input) => {
    const project = refineProject(name === 'colors.setSingleColor' ? 'bar' : 'line');
    const parsed = operations[name].parse(input);
    const result = run(project, name, input);
    if (!result.ok) throw new Error(result.message);
    const chart = chartOf(result.project.spec);
    if (!chart) throw new Error('Expected a chart');
    const control = { ...COLOR_CONTROLS, ...LEGEND_LABEL_CONTROLS }[name];
    expect(control.read(chart, parsed)).toEqual(parsed);
  });

  it('keeps a temporal column a column when coloring a category', () => {
    const result = run(temporalColumn(), 'colors.setSeriesColor', {
      ref: 'series:2023-01-01',
      color: '#d9622b',
    });
    if (!result.ok) throw new Error(result.message);
    expect(deriveChartType(result.project.spec)).toBe('column');
    const chart = chartOf(result.project.spec);
    expect(chart?.encoding.color).toEqual({
      field: 'date',
      type: 'nominal',
      legend: null,
      scale: {
        domain: ['2023-01-01', '2024-01-01'],
        range: ['#d9622b', '#b58245'],
      },
    });
  });

  it.each([false, true])('one color clears category paint, including highlight=%s', (highlight) => {
    const project = refineProject('bar');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    const spec = structuredClone(chart);
    spec.mark = { type: 'bar', fill: '#123456', stroke: '#654321', opacity: 0.7 };
    spec.encoding.color = {
      field: 'company',
      type: 'nominal',
      legend: null,
      scale: { range: ['#123456'] },
      ...(highlight ? { highlight: ['Acme'] } : {}),
    };
    const start = updateSpec(project, spec);
    const expected = structuredClone(chart);
    expected.mark = { type: 'bar', opacity: 0.7, fill: '#1b7fa3' };
    delete expected.encoding.color;
    expectEdit(
      start,
      { name: 'colors.setSingleColor', input: { color: '#1b7fa3' } },
      updateSpec(start, expected),
      'Use one color, #1b7fa3',
    );
  });

  it.each([
    ['#AbC', '#aabbcc'],
    ['#aBcDeF', '#abcdef'],
    ['#abc', '#aabbcc'],
    ['#abcdef', '#abcdef'],
  ])('normalizes %s on a string mark', (input, color) => {
    const project = refineProject('bar');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    chart.mark = 'bar';
    const start = updateSpec(project, chart);
    const expected = structuredClone(chart);
    expected.mark = { type: 'bar', fill: color };
    delete expected.encoding.color;
    expectEdit(
      start,
      { name: 'colors.setSingleColor', input: { color: input } },
      updateSpec(start, expected),
      `Use one color, ${color}`,
    );
  });

  it('names highlighted pie slices', () => {
    const project = refineProject('pie');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    const expected = structuredClone(chart);
    expected.encoding.color = { field: 'company', type: 'nominal', highlight: ['Acme', 'Beta'] };
    expectEdit(
      project,
      { name: 'colors.setHighlight', input: { values: ['Acme', 'Beta'] } },
      updateSpec(project, expected),
      'Highlight 2 slices',
    );
  });

  it('highlights the ISO category value on a temporal column', () => {
    const project = temporalColumn();
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart');
    const expected = structuredClone(chart);
    expected.encoding.color = {
      field: 'date',
      type: 'nominal',
      legend: null,
      highlight: ['2023-01-01'],
    };
    expectEdit(
      project,
      { name: 'colors.setHighlight', input: { values: ['2023-01-01'] } },
      updateSpec(project, expected),
      'Highlight 2023-01-01',
    );
  });
});
