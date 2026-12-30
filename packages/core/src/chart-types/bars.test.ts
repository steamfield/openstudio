import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { type ChartSpec, isChartSpec } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { CompositionError, RepeatedObservationsError } from '../composition';
import { embedDocument } from '../embed-document';
import revenue from '../evaluation/fixtures/revenue.studio.json';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '../export-options';
import { newProject, parseProject, serializeProject } from '../project';
import { parseEnvelope } from '../project-format/parse';
import { chartOf } from '../spec-kind';
import { barBehaviors } from './bars';
import { deriveType } from './derive';
import { chartTypeDef } from './registry';
import { markOf } from './shape';
import type { ColumnAssignment, GalleryTypeId } from './types';

// The gallery would replace the authored transform or encoding under test.
const input: ChartSpec = {
  mark: 'bar',
  data: dataTable([
    { id: 'a', region: 'West', group: 'A', amount: 12, end: 18 },
    { id: 'b', region: 'East', group: 'B', amount: 8, end: 14 },
  ]).rows,
  fields: { id: { type: 'text', role: 'identity' } },
  chrome: { title: 'Regional totals' },
  theme: { colors: { background: '#ffffff' } },
  watermark: false,
  animation: 'fluid',
  transform: [{ filter: { field: 'amount', gte: 0 } }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    x: { field: 'amount', type: 'quantitative', format: '.1f', axis: { title: 'Amount' } },
    y: { field: 'region', type: 'nominal' },
  },
};

const labels = { field: 'region', type: 'nominal' };

const values = { field: 'amount', type: 'quantitative', format: '.1f', axis: { title: 'Amount' } };

const group = { field: 'group', type: 'nominal' } as const;

const key = { field: 'id', type: 'nominal' };

const basic = { labels: ['region'], values: ['amount'] };

const grouped = { ...basic, groupBy: ['group'] };

const rows: [GalleryTypeId, ColumnAssignment, string, object][] = [
  ['bar', basic, 'bar', { key, x: values, y: labels }],
  [
    'stacked-bar',
    grouped,
    'bar',
    { key, x: { ...values, stack: 'zero' }, y: labels, color: group },
  ],
  ['grouped-bar', grouped, 'bar', { key, x: { ...values, stack: null }, y: labels, color: group }],
  ['split-bars', grouped, 'bar', { key, x: values, y: labels, column: group }],
  ['lollipop', grouped, 'lollipop', { key, x: values, y: labels, color: group }],
  ['dot', grouped, 'point', { key, x: values, y: labels, color: group }],
  [
    'range',
    { ...basic, end: ['end'] },
    'range',
    { key, x: values, y: labels, x2: { field: 'end', type: 'quantitative' } },
  ],
];

// Inference needs the original channels before the gallery assigns fields.
const inputFamily: ChartSpec = {
  mark: 'line',
  data: dataTable([
    { region: 'West', start: 1, end: 3 },
    { region: 'East', start: 2, end: 4 },
  ]).rows,
  encoding: {
    x: { field: 'end', type: 'ordinal', axis: { title: 'End' } },
    y: { field: 'start', type: 'quantitative' },
  },
};

describe('Bars', () => {
  it.each(rows)(
    '%s builds, validates, draws and derives to its own id',
    (id, assignment, mark, encoding) => {
      const built = chartTypeDef(id)?.build(input, assignment);
      if (!built || !isChartSpec(built)) throw new Error(`Expected a chart for ${id}`);
      expect(markOf(built)).toBe(mark);
      expect(built.encoding).toEqual(encoding);
      expect({
        data: built.data,
        fields: built.fields,
        chrome: built.chrome,
        theme: built.theme,
        watermark: built.watermark,
        animation: built.animation,
        transform: built.transform,
      }).toEqual({
        data: input.data,
        fields: input.fields,
        chrome: input.chrome,
        theme: input.theme,
        watermark: input.watermark,
        animation: input.animation,
        transform: input.transform,
      });
      expect(validateSpec(built).errors).toEqual([]);
      expect(compileChart(built, { width: 640, height: 480 }).marks.length).toBeGreaterThan(0);
      expect(deriveType(built)).toBe(id);
    },
  );

  it('Stacked bar charts need Group by.', () => {
    expect(() => chartTypeDef('stacked-bar')?.build(input, basic)).toThrow(
      new CompositionError('Stacked bar charts need Group by.'),
    );
  });

  it('refuses repeated years without a series but builds grouped bars with company', () => {
    const { spec } = parseEnvelope(revenue.spec);
    if (!isChartSpec(spec)) throw new Error('Expected revenue chart');
    const assignment = { labels: ['year'], values: ['revenue'] };
    expect(() => chartTypeDef('bar')?.build(spec, assignment)).toThrow(
      new RepeatedObservationsError(6, ['year'], 'revenue'),
    );
    const result = chartTypeDef('grouped-bar')?.build(spec, {
      ...assignment,
      groupBy: ['company'],
    });
    expect(result && validateSpec(result).errors).toEqual([]);
    expect(result && deriveType(result)).toBe('grouped-bar');
  });

  it('rejects a nonnumeric range endpoint', () => {
    expect(() => chartTypeDef('range')?.build(input, { ...basic, end: ['group'] })).toThrow(
      new CompositionError('Choose a numeric interval endpoint.'),
    );
  });

  it('Lollipops require a numeric X field and a category Y field.', () => {
    const build = () =>
      chartTypeDef('lollipop')?.build(input, { labels: ['end'], values: ['amount'] });
    expect(build).toThrow(CompositionError);
    expect(build).toThrow(
      new CompositionError('Lollipops require a numeric X field and a category Y field.'),
    );
  });

  it.each(rows)('%s refuses repeated category and series observations', (id, assignment) => {
    const repeated: ChartSpec = { ...input, data: [input.data[0], input.data[0]] };
    const build = () => chartTypeDef(id)?.build(repeated, assignment);
    expect(build).toThrow(CompositionError);
    expect(build).toThrow(
      new RepeatedObservationsError(
        1,
        id === 'bar' || id === 'range' ? ['region'] : ['region', 'group'],
        'amount',
      ),
    );
  });

  it('a split can show repeated labels when the panels differ', () => {
    const split: ChartSpec = {
      ...input,
      data: dataTable([
        { id: 'a', region: 'West', group: 'A', amount: 12 },
        { id: 'b', region: 'West', group: 'B', amount: 8 },
      ]).rows,
    };
    const result = chartTypeDef('split-bars')?.build(split, grouped);
    expect(result && deriveType(result)).toBe('split-bars');
    if (!result || !isChartSpec(result)) throw new Error('Expected split bars.');
    const legacy = { ...result };
    delete legacy.resolve;
    const independent = { ...legacy, resolve: { scale: { x: 'independent' as const } } };
    for (const [spec, resolution] of [
      [legacy, undefined],
      [independent, { scale: { x: 'independent' } }],
      [result, { scale: { x: 'shared' } }],
    ] as const) {
      const project = parseProject(serializeProject(newProject(spec)));
      const image = imageSpec(project.spec, DEFAULT_IMAGE_OPTIONS);
      const embed = embedDocument(project, { runtime: 'runtime', width: 768 });
      expect([project.spec, image, embed.spec].map((view) => chartOf(view)?.resolve)).toEqual([
        resolution,
        resolution,
        resolution,
      ]);
    }
    expect(chartOf(barBehaviors['split-bars'].build(independent, grouped))?.resolve).toEqual({
      scale: { x: 'independent' },
    });
  });

  it('clears channels and stacking from an incompatible previous chart', () => {
    const previous: ChartSpec = {
      ...input,
      encoding: {
        ...input.encoding,
        x: { ...input.encoding.x, stack: 'zero' },
        color: group,
        column: group,
        x2: { field: 'end', type: 'quantitative' },
      },
    };
    const result = chartTypeDef('bar')?.build(previous, basic);
    if (!result || !isChartSpec(result)) throw new Error('Expected a chart');
    expect(result.encoding).toEqual({ key, x: values, y: labels });
  });

  it.each(['lollipop', 'dot'] as const)('%s permits an omitted optional Group by', (id) => {
    const result = chartTypeDef(id)?.build(input, basic);
    if (!result || !isChartSpec(result)) throw new Error('Expected a chart');
    expect(result.encoding).toEqual({ key, x: values, y: labels });
    expect(deriveType(result)).toBe(id);
  });
});

describe('family builds', () => {
  it('can import both families directly', () => {
    for (const family of ['bars', 'columns']) {
      expect(
        execFileSync('bun', ['-e', `import './src/chart-types/${family}'`], {
          cwd: path.resolve(import.meta.dirname, '../..'),
          encoding: 'utf8',
        }),
      ).toBe('');
    }
  });

  it('uses a numeric field previously encoded as ordinal for a range endpoint', () => {
    const built = barBehaviors.range.build(inputFamily, {
      labels: ['region'],
      values: ['start'],
      end: ['end'],
    });
    if (!isChartSpec(built)) throw new Error('Expected a chart');
    expect(built.encoding.x2).toEqual({
      field: 'end',
      type: 'quantitative',
      axis: { title: 'End' },
    });
  });
});
