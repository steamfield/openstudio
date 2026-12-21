/** Placement is measured from real compiled chart layouts. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import { unplacedAnnotationIds } from './annotation-placement';

const viewport = { width: 680, height: 500 };
function notes(): ChartSpec {
  return {
    ...structuredClone(revenueSpec),
    annotations: [
      { id: 'n1', type: 'text', x: '2020-01-01', y: 200, text: 'Placed' },
      { id: 'n2', type: 'text', x: 'not-a-date', y: 5000, text: 'Outside' },
      { id: 'n3', type: 'refline', y: 300, label: 'Target' },
    ],
  };
}
it('reports the missing note in spec order, skipping notes with no id', () => {
  const spec = notes();
  spec.annotations?.push({ type: 'text', x: '2020-01-01', y: 5000, text: 'No id' });
  expect(unplacedAnnotationIds(spec, compileChart(spec, viewport))).toEqual(['n2']);
});
it('counts a phone footnote as placed', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [
      { id: 'first', type: 'text', x: '2020-01-01', y: 300, text: 'First note' },
      { id: 'foot', type: 'text', x: '2020-01-01', y: 300, text: 'Phone note' },
    ],
  };
  const layout = compileChart(spec, { width: 330, height: 500 });
  expect(layout.chrome.footnotes?.map(({ specIndex }) => specIndex)).toEqual([1]);
  expect(unplacedAnnotationIds(spec, layout)).toEqual([]);
});
it('counts annotations drawn inside facet panels', () => {
  const spec = notes();
  spec.encoding.column = { field: 'company', type: 'nominal' };
  expect(unplacedAnnotationIds(spec, compileChart(spec, viewport))).toEqual(['n2']);
});

it('keeps a quantitative anchor beyond the scale domain because the engine extrapolates it', () => {
  const spec: ChartSpec = {
    ...structuredClone(revenueSpec),
    annotations: [{ id: 'outside', type: 'text', x: '2020-01-01', y: 5000, text: 'Outside' }],
  };
  expect(unplacedAnnotationIds(spec, compileChart(spec, viewport))).toEqual([]);
});

it('reads engine unplaced indexes in spec order and skips empty ids', () => {
  const spec = notes();
  spec.annotations?.push({ type: 'refline', y: 200, id: '', label: 'No id' });
  const layout = compileChart(spec, viewport);
  layout.unplacedAnnotations = [3, 2, 0, 2];
  expect(unplacedAnnotationIds(spec, layout)).toEqual(['n1', 'n3']);
});

it.each(['hide', true] as const)(
  'does not report a phone note with responsive %s as unplaced',
  (responsive) => {
    const spec: ChartSpec = {
      ...structuredClone(revenueSpec),
      annotations: [
        { id: 'phone', type: 'text', x: '2020-01-01', y: 300, text: 'Phone', responsive },
      ],
    };
    const layout = compileChart(spec, { width: 330, height: 500 });
    expect(layout.unplacedAnnotations ?? []).toEqual([]);
    expect(unplacedAnnotationIds(spec, layout)).toEqual([]);
    expect(layout.annotations.some(({ specIndex }) => specIndex === 0)).toBe(responsive === true);
  },
);

it('reports missing notes from the active override in place of the base list', () => {
  const spec = notes();
  spec.overrides = {
    compact: {
      annotations: [{ id: 'small', type: 'text', x: 'not-a-date', y: 200, text: 'Short' }],
    },
  };
  expect(unplacedAnnotationIds(spec, compileChart(spec, { width: 330, height: 500 }))).toEqual([
    'small',
  ]);
});
