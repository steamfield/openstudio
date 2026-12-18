/** A missing price is different from free or a charge below a cent. */
import { expect, it } from 'vitest';
import { addUsage, usageDetails, usageSummary } from './session-usage';

const free = { type: 'usage' as const, inputTokens: 2000, outputTokens: 250, costUsd: 0 };

it('distinguishes free, tiny and partially priced rounds', () => {
  const first = addUsage(undefined, free);
  expect(usageSummary(first)).toBe('2,250 tokens · $0');
  const second = addUsage(first, { ...free, costUsd: 0.000005 });
  expect(usageSummary(second)).toBe('4,500 tokens · <$0.001');
  const third = addUsage(second, { ...free, costUsd: undefined });
  expect(usageSummary(third)).toBe('6,750 tokens');
  expect(usageDetails(third)).toEqual([
    '6,000 input · 750 output',
    '<$0.001 reported for 2 of 3 rounds',
  ]);
});

it('does not present empty, negative, fractional or overflowing counts as real usage', () => {
  let usage = addUsage(undefined, { type: 'usage', inputTokens: 0, outputTokens: 0 });
  expect(usageSummary(usage)).toBeUndefined();
  for (const inputTokens of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER]) {
    usage = addUsage(usage, { ...free, inputTokens, costUsd: NaN });
  }
  expect(usageSummary(usage)).toBeUndefined();
  usage = addUsage(usage, { ...free, costUsd: -0.1 });
  expect(usageDetails(usage)).toEqual([
    '2,000 input · 250 output',
    'Usage missing for 5 rounds',
    'Cost unavailable',
  ]);
});
