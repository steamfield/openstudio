/** Verifies transform column dependencies, outputs and remaining names. */
import type { Transform } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { parseTransform, ROW_PRESERVING_KEYS } from './transform-parse';
import { columnsAfterTransform, transformReads, transformWrites } from './transforms';

const read = (
  field: string,
  path: string,
  numeric = false,
  used = true,
  numericOrDate = false,
) => ({
  field,
  path: `step.${path}`,
  numeric,
  used,
  numericOrDate,
});
const columns = new Set(['group', 'x', 'y', 'dummy']);

it.each<{
  name: string;
  step: Transform;
  reads: ReturnType<typeof transformReads>;
  writes: ReturnType<typeof transformWrites>;
  after: string[];
}>([
  {
    name: 'filter',
    step: { filter: { and: [{ field: 'x', gt: 1 }, { not: { field: 'y', equal: 2 } }] } },
    reads: [read('x', 'filter.and[0].field'), read('y', 'filter.and[1].not.field')],
    writes: [],
    after: ['group', 'x', 'y', 'dummy'],
  },
  {
    name: 'calculate',
    step: { calculate: { op: '+', field: 'x', field2: 'y' }, as: 'total' },
    reads: [read('x', 'calculate.field', true), read('y', 'calculate.field2', true)],
    writes: [{ name: 'total', field: 'x', type: 'number' }],
    after: ['group', 'x', 'y', 'dummy', 'total'],
  },
  {
    name: 'aggregate',
    step: {
      aggregate: [
        { op: 'sum', field: 'x', as: 'total' },
        { op: 'count', field: 'dummy', as: 'count' },
      ],
      groupby: ['group'],
    },
    reads: [
      read('x', 'aggregate[0].field', true),
      read('dummy', 'aggregate[1].field', false, false),
      read('group', 'groupby[0]'),
    ],
    writes: [
      { name: 'total', field: 'x', type: 'number' },
      { name: 'count', field: undefined, type: 'number' },
    ],
    after: ['group', 'total', 'count'],
  },
  {
    name: 'joinaggregate',
    step: { joinaggregate: [{ op: 'distinct', field: 'x', as: 'distinct' }], groupby: ['group'] },
    reads: [read('x', 'joinaggregate[0].field'), read('group', 'groupby[0]')],
    writes: [{ name: 'distinct', field: undefined, type: 'number' }],
    after: ['group', 'x', 'y', 'dummy', 'distinct'],
  },
  {
    name: 'window',
    step: {
      window: [
        { op: 'rank', field: 'dummy', as: 'rank' },
        { op: 'lag', field: 'x', as: 'prior' },
      ],
      sort: [{ field: 'y' }],
      groupby: ['group'],
    },
    reads: [
      read('dummy', 'window[0].field', false, false),
      read('x', 'window[1].field'),
      read('group', 'groupby[0]'),
      read('y', 'sort[0].field'),
    ],
    writes: [
      { name: 'rank', field: undefined, type: 'number' },
      { name: 'prior', field: 'x', type: undefined },
    ],
    after: ['group', 'x', 'y', 'dummy', 'rank', 'prior'],
  },
  {
    name: 'timeUnit',
    step: { timeUnit: 'yearmonth', field: 'x', as: 'period' },
    reads: [read('x', 'field')],
    writes: [{ name: 'period', field: 'x' }],
    after: ['group', 'x', 'y', 'dummy', 'period'],
  },
  {
    name: 'bin',
    step: { bin: true, field: 'x', as: ['low', 'high'] },
    reads: [read('x', 'field', true)],
    writes: [
      { name: 'low', field: 'x', type: 'number' },
      { name: 'high', field: 'x', type: 'number' },
    ],
    after: ['group', 'x', 'y', 'dummy', 'low', 'high'],
  },
  {
    name: 'fold',
    step: { fold: ['x', 'y'] },
    reads: [read('x', 'fold[0]'), read('y', 'fold[1]')],
    writes: [
      { name: 'key', field: 'x', type: 'text' },
      { name: 'value', field: 'x' },
    ],
    after: ['group', 'dummy', 'key', 'value'],
  },
  {
    name: 'downsample',
    step: { downsample: { points: 3, x: 'x', y: ['y', 'dummy'], groupby: ['group'] } },
    reads: [
      read('x', 'downsample.x', false, true, true),
      read('y', 'downsample.y[0]', true),
      read('dummy', 'downsample.y[1]', true),
      read('group', 'downsample.groupby[0]'),
    ],
    writes: [],
    after: ['group', 'x', 'y', 'dummy'],
  },
  {
    name: 'framed mean',
    step: {
      window: [{ op: 'mean', field: 'y', as: 'mean' }],
      sort: [{ field: 'x' }],
      frame: [-1, 0],
    },
    reads: [read('y', 'window[0].field', true), read('x', 'sort[0].field')],
    writes: [{ name: 'mean', field: 'y', type: 'number' }],
    after: ['group', 'x', 'y', 'dummy', 'mean'],
  },
  ...(['yearquarter', 'yearweek'] as const).map((unit) => ({
    name: `${unit} start`,
    step: { timeUnit: unit, field: 'x', as: 'period', utc: true, output: 'start' as const },
    reads: [read('x', 'field')],
    writes: [{ name: 'period', field: 'x', type: 'date' as const }],
    after: ['group', 'x', 'y', 'dummy', 'period'],
  })),
  {
    name: 'density',
    step: { density: 'x', groupby: ['group'] },
    reads: [read('x', 'density'), read('group', 'groupby[0]')],
    writes: [{ name: 'value' }, { name: 'density' }],
    after: ['group', 'x', 'y', 'dummy', 'value', 'density'],
  },
])('$name tracks its reads, writes and remaining columns', ({ step, reads, writes, after }) => {
  expect(transformReads(step, 'step')).toEqual(reads);
  expect(transformWrites(step)).toEqual(writes);
  expect([...columnsAfterTransform(columns, step)]).toEqual(after);
});

it('accepts exactly one key from the requested parser subset', () => {
  expect(
    parseTransform(
      { calculate: { op: 'abs', field: 'x' }, as: 'absolute' },
      'derive',
      ROW_PRESERVING_KEYS,
    ),
  ).toEqual({ ok: true, value: { calculate: { op: 'abs', field: 'x' }, as: 'absolute' } });
  const message =
    '“derive” has unsupported transform key “filter”. Allowed keys: calculate, window, joinaggregate, bin, downsample.';
  expect(
    parseTransform({ filter: { field: 'x', equal: 1 } }, 'derive', ROW_PRESERVING_KEYS),
  ).toEqual({ ok: false, message, cause: new SyntaxError(message) });
  const multiple = '“derive” must contain exactly one supported transform key.';
  expect(
    parseTransform(
      { calculate: { op: 'abs', field: 'x' }, as: 'absolute', bin: true },
      'derive',
      ROW_PRESERVING_KEYS,
    ),
  ).toEqual({ ok: false, message: multiple, cause: new SyntaxError(multiple) });
});

it('refuses a transform with both an allowed and a disallowed key', () => {
  const message = '“derive” must contain exactly one supported transform key.';
  expect(
    parseTransform(
      { calculate: { op: 'abs', field: 'x' }, as: 'a', filter: { field: 'x', equal: 1 } },
      'derive',
      ROW_PRESERVING_KEYS,
    ),
  ).toEqual({ ok: false, message, cause: new SyntaxError(message) });
});

it('leaves columns unchanged for an unknown transform even with field and as properties', () => {
  const step = JSON.parse('{"sample":3,"field":"x","as":"other"}');
  expect(transformReads(step, 'step')).toEqual([]);
  expect(transformWrites(step)).toEqual([]);
  expect([...columnsAfterTransform(columns, step)]).toEqual(['group', 'x', 'y', 'dummy']);
});
