/** Selection routing before general chart-part inspectors are available. */
import type { ElementRef } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { routeSelection } from './selection-route';

const spec = {
  ...revenueSpec,
  annotations: [{ id: 'peak', type: 'text' as const, x: '2020', y: 300, text: 'Peak' }],
};
const note: ElementRef = { type: 'annotation', id: 'peak', index: 0, path: '/annotations/0' };
test('routes a unique annotation only on Annotate', () => {
  expect(routeSelection(note, spec, { name: 'visualize', tab: 'annotate' })).toEqual({
    part: { kind: 'annotation', id: 'peak' },
  });
  expect(routeSelection(note, spec, { name: 'visualize', tab: 'refine' })).toBeNull();
  expect(routeSelection(note, spec, { name: 'publish' })).toBeNull();
});
test('does not route chrome or repeated annotation ids', () => {
  const route = { name: 'visualize', tab: 'annotate' } as const;
  expect(
    routeSelection({ type: 'chrome', key: 'title', path: '/chrome/title' }, spec, route),
  ).toBeNull();
  expect(
    routeSelection(
      note,
      { ...spec, annotations: [...spec.annotations, ...spec.annotations] },
      route,
    ),
  ).toBeNull();
});
