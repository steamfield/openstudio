/** Drawn numeric ticks exclude dates and non-finite tick values. */
import { compileChart } from '@opendata-ai/openchart-engine';
import { expect, test } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import { drawnTicksOf } from './axis-ticks';

test('reports the first and last numeric ticks in drawn order', () => {
  const layout = compileChart(structuredClone(revenueSpec), { width: 680, height: 500 });
  const y = layout.axes.y;
  const x = layout.axes.x;
  if (!x || !y) throw new Error('Expected Cartesian axes.');
  const tick = y.ticks[0];
  y.ticks = [0, 200, 400, 600, Number.NaN, Number.POSITIVE_INFINITY].map((value) => ({
    ...tick,
    value,
  }));
  x.ticks = [new Date('2020-01-01'), new Date('2021-01-01')].map((value) => ({ ...tick, value }));
  expect(drawnTicksOf(layout)).toEqual({
    labels: { x: 2, y: 6 },
    y: { first: 0, last: 600, count: 4 },
  });
  y.ticks = [{ ...tick, value: 200 }];
  expect(drawnTicksOf(layout)).toEqual({ labels: { x: 2, y: 1 } });
});
