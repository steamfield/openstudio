/** Derivation rules and near misses, exercised through authored specs. */

import type { ChartSpec, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { dataTable } from '../../test/generate/tables-custom';
import { isSupported } from '../spec-kind';
import { deriveType, typeOfShape } from './derive';
import { chartShape, markOf, seriesField } from './shape';

const labels = { field: 'region', type: 'nominal' } satisfies EncodingChannel;
const values = { field: 'amount', type: 'quantitative' } satisfies EncodingChannel;
const color = { field: 'group', type: 'nominal' } satisfies EncodingChannel;
const horizontal: Encoding = { x: values, y: labels };
const vertical: Encoding = { x: labels, y: values };
const stacks = [undefined, true, 'zero', 'normalize', 'center', false, null] as const;
const barStacks = [...stacks, 'group', 'overlay'] as const;

function chart(mark: ChartSpec['mark'], encoding: Encoding = horizontal): ChartSpec {
  // Inference needs the original channels before the gallery assigns fields.
  const spec = {
    mark,
    encoding,
    data: dataTable([{ region: 'West', amount: 12, group: 'A' }]).rows,
  };
  // Includes incomplete mark/channel pairs that the gallery must classify before validation.
  return spec as ChartSpec;
}

describe('Bars', () => {
  it.each([
    ['bar', horizontal],
    ['stacked-bar', { ...horizontal, color }],
    ['grouped-bar', { ...horizontal, x: { ...values, stack: null }, color }],
    ['grouped-bar', { ...horizontal, x: { ...values, stack: 'group' }, color }],
    ['custom', { ...horizontal, x: { ...values, stack: 'overlay' }, color }],
    ['bar', { ...horizontal, x: { ...values, stack: 'overlay' } }],
    ['bar', { ...horizontal, color: labels }],
    ['bar', { ...horizontal, color: { value: 'black' }, detail: color }],
    ['custom', { x: values, y: values }],
  ] satisfies [string, Encoding][])(
    'reads %s from its axes and color, including one series',
    (type, encoding) => {
      expect(deriveType(chart('bar', encoding))).toBe(type);
    },
  );

  it.each(barStacks)('column facets take precedence over stack %s', (stack) => {
    expect(
      deriveType(
        chart('bar', {
          ...horizontal,
          x: { ...values, stack },
          color,
          column: color,
        }),
      ),
    ).toBe('split-bars');
  });

  it.each(['lollipop', 'range'] as const)('reads the %s mark in either notation', (mark) => {
    expect(deriveType(chart(mark))).toBe(mark);
    expect(deriveType(chart({ type: mark }))).toBe(mark);
  });

  it.each(['facet', 'row'] as const)('%s panels preserve the underlying bar type', (facet) => {
    expect(deriveType(chart('bar', { ...horizontal, [facet]: color }))).toBe('bar');
    expect(deriveType(chart('bar', { ...horizontal, color, [facet]: color }))).toBe('stacked-bar');
  });
});

describe('Columns', () => {
  it.each([
    ['column', vertical],
    ['stacked-column', { ...vertical, color }],
    ['grouped-column', { ...vertical, y: { ...values, stack: false }, color }],
    ['grouped-column', { ...vertical, y: { ...values, stack: 'group' }, color }],
    ['custom', { ...vertical, y: { ...values, stack: 'overlay' }, color }],
    ['custom', { ...vertical, column: color }],
    ['custom', { ...vertical, color, column: color }],
    ['column', { x: { field: 'date', type: 'temporal' }, y: values }],
  ] satisfies [string, Encoding][])('reads %s from vertical bars', (type, encoding) => {
    expect(deriveType(chart({ type: 'bar' }, encoding))).toBe(type);
  });

  it.each(['facet', 'row'] as const)('%s panels preserve the underlying column type', (facet) => {
    expect(deriveType(chart('bar', { ...vertical, [facet]: color }))).toBe('column');
    expect(deriveType(chart('bar', { ...vertical, color, [facet]: color }))).toBe('stacked-column');
  });
});

describe('Lines and areas', () => {
  it.each(stacks)('area stack %s requires a series to be stacked-area', (stack) => {
    const encoding = { ...vertical, y: { ...values, stack } };
    expect(deriveType(chart('area', encoding))).toBe('area');
    expect(deriveType(chart('area', { ...encoding, color }))).toBe(
      stack === false || stack === null ? 'area' : 'stacked-area',
    );
  });

  it('reads line independently of stacking and facets', () => {
    expect(deriveType(chart('line', { ...vertical, color }))).toBe('line');
    expect(deriveType(chart({ type: 'line' }, { ...vertical, column: color }))).toBe('line');
  });

  it('counts only a different color field as series', () => {
    expect([
      seriesField(chart('line', { ...vertical, color })),
      seriesField(chart('bar', { ...horizontal, color: labels })),
      seriesField(chart('bar', { ...horizontal, color: { value: 'black' }, detail: color })),
      seriesField(chart('bar', { ...horizontal, detail: color })),
      seriesField(chart('arc', { theta: values, color: labels })),
    ]).toEqual(['group', undefined, undefined, undefined, undefined]);
  });
});

describe('Parts of a whole', () => {
  it.each([
    ['pie', 'arc'],
    ['pie', { type: 'arc' }],
    ['pie', { type: 'arc', innerRadius: 0 }],
    ['donut', { type: 'arc', innerRadius: 0.6 }],
    ['pie', { type: 'arc', startAngle: -Math.PI, endAngle: Math.PI }],
    ['custom', { type: 'arc', startAngle: -Math.PI / 2, endAngle: Math.PI / 2 }],
    ['election-donut', { type: 'arc', innerRadius: 0.6, endAngle: Math.PI }],
  ] satisfies [string, ChartSpec['mark']][])(
    'reads %s from the arc sweep and hole',
    (type, mark) => {
      expect(deriveType(chart(mark, { theta: values, color: labels }))).toBe(type);
    },
  );
});

it('distinguishes a half donut from a quarter sweep', () => {
  const encoding = { theta: values, color: labels };
  expect(
    deriveType(
      chart(
        { type: 'arc', innerRadius: 0.6, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 },
        encoding,
      ),
    ),
  ).toBe('election-donut');
  expect(
    deriveType(chart({ type: 'arc', startAngle: -Math.PI / 2, endAngle: Math.PI / 2 }, encoding)),
  ).toBe('custom');
  expect(
    deriveType(
      chart({ type: 'arc', innerRadius: 0.6, startAngle: 0, endAngle: Math.PI / 2 }, encoding),
    ),
  ).toBe('custom');
});

describe('Distribution', () => {
  it('reads histogram in either mark notation', () => {
    expect(deriveType(chart('histogram', { x: values }))).toBe('histogram');
    expect(deriveType(chart({ type: 'histogram' }, { x: values }))).toBe('histogram');
  });
});

describe('Correlation', () => {
  it.each(['point', 'circle', 'beeswarm'] as const)(
    '%s uses dot only with a categorical axis',
    (mark) => {
      expect(deriveType(chart(mark))).toBe('dot');
      expect(deriveType(chart({ type: mark }, { x: labels, y: values }))).toBe('dot');
      expect(deriveType(chart(mark, { x: values, y: { ...labels, type: 'ordinal' } }))).toBe('dot');
      expect(deriveType(chart(mark, { x: values, y: values }))).toBe('point');
      expect(deriveType(chart(mark, { x: { ...labels, type: 'temporal' }, y: values }))).toBe(
        'point',
      );
    },
  );
});

describe('Tables and maps', () => {
  it.each(['table', 'map'])('reads the %s spec discriminant', (id) => {
    const spec = referencePatterns.find((pattern) => pattern.id === id)?.spec;
    if (!spec || !isSupported(spec)) throw new Error(`Missing supported sample ${id}.`);
    expect(deriveType(spec)).toBe(id);
    expect(chartShape(spec)).toEqual({
      kind: id,
      mark: null,
      orientation: 'other',
      series: false,
      stacked: false,
      overlaid: false,
      facet: null,
      fullSweep: false,
      halfSweep: false,
      hole: false,
      categoryAxis: false,
    });
  });
});

describe('shape facts', () => {
  it('reads the complete horizontal grouped-bar shape', () => {
    const spec = chart(
      { type: 'bar' },
      { ...horizontal, x: { ...values, stack: null }, color, column: color },
    );
    expect(chartShape(spec)).toEqual({
      kind: 'chart',
      mark: 'bar',
      orientation: 'horizontal',
      series: true,
      stacked: false,
      overlaid: false,
      facet: 'column',
      fullSweep: false,
      halfSweep: false,
      hole: false,
      categoryAxis: false,
    });
    expect(markOf(spec)).toBe('bar');
  });

  it('falls back to custom for marks outside the decision table', () => {
    expect(deriveType(chart('rect'))).toBe('custom');
    expect(typeOfShape({ ...chartShape(chart('rect')), mark: 'future-mark' })).toBe('custom');
  });
});
