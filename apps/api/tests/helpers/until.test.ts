import { afterEach, expect, jest, test } from 'bun:test';
import { until } from './until';

afterEach(() => jest.useRealTimers());

test('a condition deadline expires while the application clock is frozen', async () => {
  jest.useFakeTimers();
  const frozen = { date: Date.now(), performance: performance.now() };
  const error = await until('an absent condition', () => false).catch((error: unknown) => error);
  expect({
    error,
    clock: { date: Date.now(), performance: performance.now() },
  }).toEqual({
    error: new Error('Timed out waiting for an absent condition'),
    clock: frozen,
  });
}, 10000);
