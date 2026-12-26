/** Color advice follows the chart's current highlight. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { chartReport } from './chart';
import { size } from './report.test-support';

it('keeps the crowded color warning until a series is highlighted', () => {
  const spec: ChartSpec = {
    mark: 'bar',
    data: dataTable(Array.from({ length: 7 }, (_, i) => ({ state: `State ${i}`, value: i }))).rows,
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'state', type: 'nominal' },
      color: { field: 'state', type: 'nominal', highlight: [] },
    },
  };
  const codes = () => chartReport(spec, size).report.checks.map(({ code }) => code);
  expect(codes()).toEqual(['color.crowded', 'contrast.unknown-background']);
  spec.encoding.color = { field: 'state', type: 'nominal', highlight: ['State 1'] };
  expect(codes()).toEqual(['contrast.unknown-background']);
});
