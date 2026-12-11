/** Pins the shared weekly-budget sentences and compact token boundaries. */
import { expect, test } from 'vitest';
import { isUsage, type MemberUsage } from '../accounts/usage';
import { tokenCount, usageLines } from './usage-words';

const usage: MemberUsage = {
  weekStart: 0,
  resetsAt: 604800000,
  spentUsd: 0.1,
  limitUsd: 0.5,
  inputTokens: 100000,
  outputTokens: 10000,
  turns: 1,
};

test.each([
  [
    null,
    0.1,
    ['This week: $0.10', 'No weekly limit. 110k tokens. The week starts again Monday 00:00 UTC.'],
  ],
  [0.5, 0.1, ['This week: $0.10 of $0.50', '110k tokens. Resets Monday 00:00 UTC.']],
  [0.5, 0.4, ['This week: $0.40 of $0.50', '$0.10 left, 110k tokens. Resets Monday 00:00 UTC.']],
  [
    0.5,
    0.5,
    [
      'This week: $0.50 of $0.50',
      '110k tokens this week.',
      "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    ],
  ],
  [
    0,
    0,
    [
      'This week: $0.00 of $0.00',
      '110k tokens this week.',
      "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
    ],
  ],
])('describes a limit of %s with spend %s', (limitUsd, spentUsd, expected) => {
  expect(usageLines({ ...usage, limitUsd, spentUsd })).toEqual(expected);
});

test.each([
  [999, '999'],
  [1000, '1k'],
  [999499, '999k'],
  [999500, '1M'],
  [1840000, '1.84M'],
  [2000000, '2M'],
])('formats %s tokens as %s', (tokens, expected) => {
  expect(tokenCount(tokens)).toBe(expected);
});

const { limitUsd: _limit, ...missingLimit } = usage;
const { turns: _turns, ...missingTurns } = usage;

test.each([
  ['missing limit', missingLimit, false],
  ['missing turns', missingTurns, false],
  ['string spend', { ...usage, spentUsd: '0.1' }, false],
  ['non-finite tokens', { ...usage, inputTokens: Number.POSITIVE_INFINITY }, false],
  ['null body', null, false],
  ['valid report', usage, true],
  ['no weekly limit', { ...usage, limitUsd: null }, true],
])('checks a member usage body with %s', (_name, body, valid) => {
  expect(isUsage(body)).toBe(valid);
});
