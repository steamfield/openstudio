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

it('reports visible text covering a column and clears the warning when it moves away', () => {
  const text = 'North rebounded after the new store opened in March, the biggest since 2019';
  const chart: ChartSpec = {
    mark: 'bar',
    data: dataTable([
      { Branch: 'North', Visits: 80 },
      { Branch: 'South', Visits: 100 },
      { Branch: 'East', Visits: 40 },
      { Branch: 'West', Visits: null },
    ]).rows,
    encoding: {
      x: { field: 'Branch', type: 'nominal' },
      y: { field: 'Visits', type: 'quantitative' },
    },
  };
  function warnings(x: string, y: number) {
    const spec: ChartSpec = { ...chart, annotations: [{ type: 'text', x, y, text }] };
    const layout = compileChart(structuredClone(spec), { width: 768, height: 500 });
    return designReview(
      spec,
      { kind: 'chart', instance: { layout } },
      { clientWidth: 768, clientHeight: 500 },
    ).filter(({ code }) => code === 'note.overlap');
  }
  expect(warnings('North', 80)).toEqual([
    {
      code: 'note.overlap',
      severity: 'warning',
      status: 'failed',
      origin: 'author',
      path: '/annotations/0',
      viewport: { width: 768, height: 500 },
      message: `The note “${text}” covers a mark. Move the note or shorten it.`,
    },
  ]);
  expect(warnings('East', 80)).toEqual([]);
});
