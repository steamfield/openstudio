/** Regression coverage for Refine control read-back. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { run } from '../../test/fixtures/operation-assertions';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { refineProject } from '../../test/fixtures/refine-projects';
import { deriveChartType } from '../chart-type';
import { CHART_TYPE_METADATA } from '../chart-types/metadata';
import { OperationRefusedError } from '../operations/types';
import { newProject, updateSpec } from '../project';
import { chartOf } from '../spec-kind';
import {
  REFINE_CONTROLS,
  refineOf,
  requireRefineOperation,
  SECTION_ORDER,
  SETTING_NAMES,
} from './controls';

describe('Refine declarations', () => {
  it('orders sections independently of declaration order', () => {
    expect(SECTION_ORDER).toEqual([
      'axes',
      'colors',
      'labels',
      'bars',
      'lines',
      'areas',
      'slices',
      'points',
      'sorting',
      'legend',
      'geography',
      'match',
      'color',
      'symbols',
      'readers',
    ]);
    for (const [type, sections] of [
      ['bar', ['axes', 'colors', 'labels', 'bars', 'sorting']],
      ['line', ['axes', 'colors', 'labels', 'lines', 'legend']],
      ['pie', ['colors', 'labels', 'legend']],
      ['choropleth', ['geography', 'match', 'color', 'readers']],
      ['symbolMap', ['geography', 'match', 'symbols', 'readers']],
    ] as const) {
      expect(refineOf(refineProject(type).spec).map(({ section }) => section)).toEqual(sections);
    }
  });
  it.each(CHART_TYPE_METADATA.filter(({ id }) => id !== 'table'))(
    'builds the $id fixture as its own derived type',
    ({ id }) => {
      if (id === 'table') throw new Error('Expected a chart fixture.');
      expect(deriveChartType(refineProject(id).spec)).toBe(id);
    },
  );
  it('names every declared setting', () => {
    for (const { refine } of CHART_TYPE_METADATA)
      for (const { operations } of refine)
        for (const name of operations) expect(SETTING_NAMES[name]).toBeTypeOf('string');
  });
  it.each([
    ['pie', 'axis.setTitle', 'Axis title does not apply to a pie chart.'],
    ['area', 'sorting.setOrder', 'Sorting does not apply to an area chart.'],
    ['histogram', 'legend.setShown', 'Legend visibility does not apply to a histogram.'],
  ] as const)('refuses %s / %s with its setting name', (type, name, message) => {
    expect(() => requireRefineOperation(refineProject(type), name)).toThrow(
      new OperationRefusedError(message),
    );
  });
  it('uses the spec rather than a stale stored type', () => {
    expect(() =>
      requireRefineOperation({ ...refineProject('pie'), chartType: 'line' }, 'axis.setTitle'),
    ).toThrow('Axis title does not apply to a pie chart.');
  });
  it('allows listed settings and leaves custom, table and map checks to operations', () => {
    expect(() => requireRefineOperation(refineProject('line'), 'colors.setPalette')).not.toThrow();
    const project = refineProject('column');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected chart');
    const faceted = structuredClone(chart);
    faceted.encoding.column = { field: 'region', type: 'nominal' };
    const custom = updateSpec(project, faceted);
    expect(deriveChartType(custom.spec)).toBe('custom');
    const mapPattern = referencePatterns.find(({ id }) => id === 'map');
    if (!mapPattern) throw new Error('Missing map fixture');
    const map = newProject(mapPattern.spec);
    for (const item of [custom, newProject(ratesTable), map]) {
      expect(refineOf(item.spec)).toEqual([]);
      expect(() => requireRefineOperation(item, 'unlisted.setting')).not.toThrow();
    }
  });
  it('reports an unnamed setting as a programming error', () => {
    expect(() => requireRefineOperation(refineProject('line'), 'unlisted.setting')).toThrow(Error);
  });
  it('keeps field operations outside the guard', () => {
    const project = refineProject('pie');
    const spec = chartOf(project.spec);
    if (!spec) throw new Error('Expected chart');
    const withAxis = structuredClone(spec);
    withAxis.encoding.x = { field: 'revenue', type: 'quantitative' };
    const authored = updateSpec(project, withAxis);
    expect(deriveChartType(authored.spec)).toBe('pie');
    const expected = structuredClone(withAxis);
    expected.encoding.x = { field: 'profit', type: 'quantitative' };
    expect(run(authored, 'axis.setField', { axis: 'x', field: 'profit' })).toEqual({
      ok: true,
      project: updateSpec(authored, expected),
      label: 'Set the horizontal axis field to profit',
    });
    const changed = run(project, 'colors.setField', { field: 'company' });
    expect(changed.ok).toBe(true);
  });
});

describe('Refine controls on authored specs', () => {
  it('reads an empty title from a hidden axis', () => {
    const control = REFINE_CONTROLS['axis.setTitle'];
    const chart: ChartSpec = {
      ...rates,
      encoding: {
        ...rates.encoding,
        y: { field: 'Rate', type: 'quantitative', axis: false },
      },
    };
    expect(control.read(chart, { axis: 'y', title: 'old' })).toEqual({ axis: 'y', title: '' });
  });
});
