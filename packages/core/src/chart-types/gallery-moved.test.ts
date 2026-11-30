/** Gallery builds retain the current document when changing chart type. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { chartTypeDef } from './registry';

const assignment = { labels: ['year'], values: ['revenue'], groupBy: ['company'] };

it('builds another type around the current document', () => {
  const next = chartTypeDef('area')!.build(revenueSpec, assignment);
  expect(next).toMatchObject({ mark: 'area', encoding: { key: { field: 'id', type: 'nominal' } } });
  expect(next.data).toBe(revenueSpec.data);
  expect(next.fields).toBe(revenueSpec.fields);
  expect(next.chrome).toBe(revenueSpec.chrome);
  expect(next.theme).toBe(revenueSpec.theme);
  expect(next.watermark).toBe(revenueSpec.watermark);
  expect(next.animation).toBe(revenueSpec.animation);
});

it('keeps the current chart transform', () => {
  const transform: ChartSpec['transform'] = [{ filter: { field: 'company', equal: 'Amazon' } }];
  const next = chartTypeDef('area')!.build({ ...revenueSpec, transform }, assignment);
  expect(next).toMatchObject({ transform });
});

it('rejects an assignment that cannot build the chart', () => {
  expect(() =>
    chartTypeDef('area')!.build(revenueSpec, { labels: ['missing'], values: ['revenue'] }),
  ).toThrow('missing is not in the data.');
});
