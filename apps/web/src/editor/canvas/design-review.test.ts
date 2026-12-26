/** Editor review of the same series before and after a highlight. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { designReview } from './design-review';

it('keeps unrelated editor diagnostics when a highlight resolves crowded colors', () => {
  const spec: ChartSpec = {
    mark: 'bar',
    data: dataTable(Array.from({ length: 7 }, (_, i) => ({ city: `City ${i}`, rate: i }))).rows,
    encoding: {
      x: { field: 'rate', type: 'quantitative' },
      y: { field: 'city', type: 'nominal' },
      color: { field: 'city', type: 'nominal' },
    },
  };
  function codes() {
    const layout = compileChart(structuredClone(spec), { width: 766, height: 500 });
    return designReview(
      spec,
      { kind: 'chart', instance: { layout } },
      {
        clientWidth: 766,
        clientHeight: 500,
      },
    ).map(({ code }) => code);
  }
  expect(codes()).toEqual(['color.crowded', 'contrast.unknown-background']);
  spec.encoding.color = { field: 'city', type: 'nominal', highlight: 'City 1' };
  expect(codes()).toEqual(['contrast.unknown-background']);
});
