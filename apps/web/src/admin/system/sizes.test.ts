/** Pins decimal size rounding, elapsed uptime and local backup dates. */
import { expect, test } from 'vitest';
import { bytesLabel, pastLabel, uptimeLabel } from './sizes';

const now = new Date(2026, 11, 8, 0, 5).getTime();

test('decimal sizes carry rounded thousands into the next unit', () => {
  expect([0, 999, 1000, 999499, 999600, 1e6, 18.4e9, 50e9, 1.2e12].map(bytesLabel)).toEqual([
    '0 bytes',
    '999 bytes',
    '1 KB',
    '999 KB',
    '1 MB',
    '1 MB',
    '18.4 GB',
    '50 GB',
    '1.2 TB',
  ]);
});

test('uptime floors minutes, hours and days and uses singular units', () => {
  expect(
    [59000, 60000, 59 * 60000, 3600000, (24 * 60 - 1) * 60000, 86400000, 2 * 86400000].map(
      (elapsed) => uptimeLabel(now - elapsed, now),
    ),
  ).toEqual(['0 minutes', '1 minute', '59 minutes', '1 hour', '23 hours', '1 day', '2 days']);
});

test('past dates follow local calendar days across midnight', () => {
  expect(
    [new Date(2026, 11, 8, 0, 1), new Date(2026, 11, 7, 23, 55), new Date(2026, 9, 2, 9, 5)].map(
      (date) => pastLabel(date.getTime(), now),
    ),
  ).toEqual(['today at 00:01', 'yesterday at 23:55', 'on 2 October at 09:05']);
});
