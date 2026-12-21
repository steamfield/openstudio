/** Selection routing before general chart-part inspectors are available. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, test } from 'vitest';
import { routeSelection } from './selection-route';

const spec = {
  ...revenueSpec,
  annotations: [{ id: 'peak', type: 'text' as const, x: '2020', y: 300, text: 'Peak' }],
};
const note: ElementRef = { type: 'annotation', id: 'peak', index: 0, path: '/annotations/0' };
test('routes a unique annotation on Annotate and opens Annotate from Refine', () => {
  expect(routeSelection(note, spec, { name: 'visualize', tab: 'annotate' })).toEqual({
    part: { kind: 'annotation', id: 'peak' },
  });
  expect(routeSelection(note, spec, { name: 'visualize', tab: 'refine' })).toEqual({
    part: { kind: 'annotation', id: 'peak' },
    tab: 'annotate',
  });
  expect(routeSelection(note, spec, { name: 'publish' })).toBeNull();
});
test('routes chrome to Annotate but refuses repeated annotation ids', () => {
  const route = { name: 'visualize', tab: 'annotate' } as const;
  expect(
    routeSelection({ type: 'chrome', key: 'title', path: '/chrome/title' }, spec, route),
  ).toEqual({ part: { kind: 'chrome', key: 'title' } });
  expect(
    routeSelection(
      note,
      { ...spec, annotations: [...spec.annotations, ...spec.annotations] },
      route,
    ),
  ).toBeNull();
});

test.each(['chart-type', 'refine', 'layout'] as const)(
  'opens Refine from %s for axis, series and legend',
  (tab) => {
    for (const [element, part] of [
      [
        { type: 'axis', axis: 'x' },
        { kind: 'axis', axis: 'x' },
      ],
      [
        { type: 'series', series: 'Amazon' },
        { kind: 'series', name: 'Amazon' },
      ],
      [{ type: 'legend' }, { kind: 'legend' }],
    ] as const)
      expect(routeSelection(element, spec, { name: 'visualize', tab })).toEqual({
        part,
        ...(tab === 'refine' ? {} : { tab: 'refine' }),
      });
  },
);
test('axis clicks open Refine except during placement and y2 or Publish clicks route nowhere', () => {
  expect(
    routeSelection({ type: 'axis', axis: 'x' }, spec, { name: 'visualize', tab: 'annotate' }),
  ).toEqual({ part: { kind: 'axis', axis: 'x' }, tab: 'refine' });
  expect(
    routeSelection(
      { type: 'axis', axis: 'x' },
      spec,
      { name: 'visualize', tab: 'annotate' },
      true,
      true,
    ),
  ).toEqual({ part: { kind: 'axis', axis: 'x' } });
  expect(
    routeSelection({ type: 'axis', axis: 'y2' }, spec, { name: 'visualize', tab: 'refine' }),
  ).toBeNull();
  for (const element of [
    { type: 'axis', axis: 'x' },
    { type: 'series', series: 'Amazon' },
    { type: 'legend' },
    note,
  ] as const)
    expect(routeSelection(element, spec, { name: 'publish' })).toBeNull();
  for (const tab of ['chart-type', 'refine', 'layout', 'annotate'] as const)
    expect(
      routeSelection({ type: 'chrome', key: 'title' }, spec, { name: 'visualize', tab }),
    ).toEqual({
      part: { kind: 'chrome', key: 'title' },
      ...(tab === 'annotate' ? {} : { tab: 'annotate' }),
    });
});

test('does not open base settings for a compact note with the same id', () => {
  const small = { ...spec.annotations[0], text: 'Short' };
  expect(
    routeSelection(
      { type: 'annotation', id: 'peak', index: 0, path: '/overrides/compact/annotations/0' },
      { ...spec, overrides: { compact: { annotations: [small] } } },
      { name: 'visualize', tab: 'refine' },
      true,
    ),
  ).toBeNull();
});
