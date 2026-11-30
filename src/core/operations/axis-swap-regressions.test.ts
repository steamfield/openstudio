/** Swapping axes preserves the meaning of authored sorts. */
import type { EncodingChannel } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { authored } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';
import { categoryOrderOf } from '../refine/category-order';
import { sortOf } from '../refine/readers';
import { chartOf } from '../spec-kind';

test('swapping a value-sorted dot plot keeps largest-first category order', () => {
  const sorted = run(refineProject('dot'), 'sorting.setOrder', {
    axis: 'y',
    by: 'value',
    descending: true,
  });
  if (!sorted.ok) throw new Error(sorted.message);
  const before = chartOf(sorted.project.spec);
  if (!before) throw new Error('Expected chart.');
  expect(categoryOrderOf(before, 'y')).toEqual(['Core', 'Beta', 'Acme']);
  const swapped = run(sorted.project, 'axis.swap', {});
  if (!swapped.ok) throw new Error(swapped.message);
  const chart = chartOf(swapped.project.spec);
  if (!chart) throw new Error('Expected chart.');
  expect(chart.encoding).toEqual({
    ...before.encoding,
    x: { ...before.encoding.y, sort: '-y' },
    y: before.encoding.x,
  });
  expect({ x: chart.encoding.x?.sort, y: chart.encoding.y?.sort }).toEqual({
    x: '-y',
    y: undefined,
  });
  expect(categoryOrderOf(chart, 'x')).toEqual(['Core', 'Beta', 'Acme']);
  expect(sortOf(chart, 'x')).toEqual({ by: 'value', descending: true });
});

test.each<[EncodingChannel['sort'], EncodingChannel['sort']]>([
  ['x', 'y'],
  ['-x', '-y'],
  ['y', 'x'],
  ['-y', '-x'],
  ['ascending', 'ascending'],
  ['descending', 'descending'],
  [null, null],
  [
    ['Core', 'Beta', 'Acme'],
    ['Core', 'Beta', 'Acme'],
  ],
  [
    { field: 'revenue', order: 'descending' },
    { field: 'revenue', order: 'descending' },
  ],
])('swapping both channels rewrites only axis-reference sort %j', (sort, expected) => {
  const project = authored('dot', (chart) => {
    if (!chart.encoding.x || !chart.encoding.y) throw new Error('Expected axes.');
    chart.encoding.x.sort = structuredClone(sort);
    chart.encoding.y.sort = structuredClone(sort);
  });
  const before = chartOf(project.spec);
  if (!before) throw new Error('Expected chart.');
  const swapped = run(project, 'axis.swap', {});
  if (!swapped.ok) throw new Error(swapped.message);
  expect(chartOf(swapped.project.spec)?.encoding).toEqual({
    ...before.encoding,
    x: { ...before.encoding.y, sort: expected },
    y: { ...before.encoding.x, sort: expected },
  });
});
