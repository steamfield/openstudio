import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { automaticHeight } from './automatic-height';

// Authored charts can reserve space for a legend or metric strip, or grow each facet independently.
const base: ChartSpec = {
  mark: 'point',
  watermark: false,
  data: dataTable(
    Array.from({ length: 6 }, (_, i) => ({
      period: `Week ${i}`,
      visits: 10 + i,
      region: `Region ${i}`,
    })),
  ).rows,
  encoding: {
    x: { field: 'period', type: 'nominal' },
    y: { field: 'visits', type: 'quantitative' },
  },
};

function heights(spec: ChartSpec, width: number) {
  const compile = (height: number) => compileChart(structuredClone(spec), { width, height });
  const input = automaticHeight(width, compile);
  return { input, output: compile(input).dimensions.height };
}

it('reserves the top legend while letting the engine grow the title once', () => {
  expect(
    heights(
      {
        ...base,
        legend: { position: 'top' },
        chromeLayout: 'grow',
        chrome: { title: 'Regional traffic' },
        encoding: { ...base.encoding, color: { field: 'region', type: 'nominal' } },
      },
      320,
    ),
  ).toEqual({ input: 436, output: 462.15 });
});

it('reserves a metric strip only at widths that draw it', () => {
  const spec = { ...base, metrics: [{ label: 'Visits', value: '75' }] };
  expect([heights(spec, 768), heights(spec, 320)]).toEqual([
    { input: 480.7, output: 480.7 },
    { input: 400, output: 400 },
  ]);
});

it('accounts for stacked panels once even when the figure grows beyond the layout input', () => {
  expect(
    heights(
      {
        ...base,
        encoding: { ...base.encoding, facet: { field: 'region', type: 'nominal', columns: 1 } },
      },
      320,
    ),
  ).toEqual({ input: 400, output: 995 });
});
