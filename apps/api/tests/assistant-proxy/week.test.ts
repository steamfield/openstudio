/** Pins Monday UTC boundaries and rounded token pricing through the public functions. */
import { expect, test } from 'bun:test';
import {
  DAY_MS,
  dayStart,
  microsFromUsd,
  turnCostMicros,
  usdFromMicros,
  WEEK_MS,
  weekResetsAt,
  weekStart,
} from '../../src/assistant-proxy/week';

const monday = Date.parse('2026-12-07T00:00:00.000Z');

test('Sunday at its last millisecond belongs to the Monday six days earlier', () => {
  expect(weekStart(monday - 1)).toBe(Date.parse('2026-11-30T00:00:00.000Z'));
});

test('Monday at UTC midnight starts its own week', () => {
  expect(weekStart(monday)).toBe(monday);
});

test('the reset is exactly seven UTC days after the week starts', () => {
  expect([DAY_MS, WEEK_MS, weekResetsAt(monday), weekResetsAt(monday + 3 * DAY_MS)]).toEqual([
    86_400_000,
    604_800_000,
    monday + 604_800_000,
    monday + 604_800_000,
  ]);
});

test('daily usage buckets start at UTC midnight', () => {
  expect([dayStart(monday - 1), dayStart(monday + DAY_MS - 1)]).toEqual([monday - DAY_MS, monday]);
});

test('a million input tokens at three dollars cost three million microdollars', () => {
  expect(
    turnCostMicros({ inputTokens: 1_000_000, outputTokens: 0 }, { inputPrice: 3, outputPrice: 10 }),
  ).toBe(3_000_000);
});

test('fractional token costs round to the nearest microdollar after both prices are added', () => {
  expect([
    turnCostMicros({ inputTokens: 1234, outputTokens: 0 }, { inputPrice: 0.075, outputPrice: 0 }),
    turnCostMicros({ inputTokens: 1, outputTokens: 1 }, { inputPrice: 0.4, outputPrice: 0.4 }),
  ]).toEqual([93, 1]);
});

test('dollars convert to integer microdollars and back', () => {
  expect([microsFromUsd(25.5), microsFromUsd(0.0000006), usdFromMicros(25_500_000)]).toEqual([
    25_500_000, 1, 25.5,
  ]);
});
