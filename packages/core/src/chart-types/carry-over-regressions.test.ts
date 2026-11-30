/** Destination-row and missing-axis cases for safe switching. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { chartOf } from '../spec-kind';
import { carryOver } from './carry-over';

const previous: ChartSpec = {
  mark: 'line',
  data: [
    { label: 1, value: 10, series: 'A' },
    { label: 2, value: 20, series: 'B' },
  ],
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
  expect(carried?.annotations).toEqual([previous.annotations?.[0]]);
  expect(carried?.encoding.color).toEqual({
    field: 'series',
    type: 'nominal',
    scale: { domain: ['A'], range: ['#ff0000'] },
  });
  expect({ previous, next }).toEqual(before);
});

it('keeps only anchors on an axis the destination has', () => {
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

it('uses numeric strings in the observed extent without treating missing values as zero', () => {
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
  ]);
});

it('ignores non-stringifiable category cells while retaining notes on present categories', () => {
  const next: ChartSpec = {
    ...previous,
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
