/** Pins the member time bands and local calendar deadlines without relying on the host clock. */
import { expect, test } from 'vitest';
import { expiryLabel, inviteExpiryLabel, lastActiveLabel } from './member-times';

// Local calendar constructors exercise the same time zone as the app, including midnight.
const now = new Date(2026, 11, 8, 15, 30).getTime();
const minute = 60_000;
const hour = 60 * minute;

test.each([
  [null, 'Never'],
  [now, 'Now'],
  [now - 59_000, 'Now'],
  [now - minute, '1 minute ago'],
  [now - 59 * minute, '59 minutes ago'],
  [now - hour, '1 hour ago'],
  [now - 2 * hour, '2 hours ago'],
  [now - 23 * hour - 59 * minute, '23 hours ago'],
  [now - 24 * hour, 'Yesterday'],
  [new Date(2026, 10, 28, 12).getTime(), '28 November'],
  [new Date(2025, 10, 28, 12).getTime(), '28 November 2025'],
])('last activity %s reads %s', (timestamp, label) => {
  expect(lastActiveLabel(timestamp, now)).toBe(label);
});

test('activity across midnight keeps the elapsed band before the previous-day label', () => {
  const midnightNow = new Date(2026, 11, 9, 0, 5).getTime();
  expect([
    lastActiveLabel(new Date(2026, 11, 8, 23, 55).getTime(), midnightNow),
    lastActiveLabel(new Date(2026, 11, 8, 0, 1).getTime(), midnightNow),
  ]).toEqual(['10 minutes ago', 'Yesterday']);
});

test.each([
  [new Date(2026, 11, 8, 16, 30).getTime(), now, 'today at 16:30'],
  [
    new Date(2026, 11, 9, 0, 30).getTime(),
    new Date(2026, 11, 8, 23, 30).getTime(),
    'tomorrow at 00:30',
  ],
  [new Date(2026, 11, 15, 9, 5).getTime(), now, 'on 15 December at 09:05'],
  [new Date(2027, 0, 2, 9, 5).getTime(), now, 'on 2 January 2027 at 09:05'],
])('reset deadline %s relative to %s reads %s', (timestamp, clock, label) => {
  expect(expiryLabel(timestamp, clock)).toBe(label);
});

test.each([
  [now + 7 * 24 * hour - 1, 'Expires in 7 days'],
  [now + 24 * hour, 'Expires in 1 day'],
  [now + 24 * hour - 1, 'Expires in 24 hours'],
  [now + hour, 'Expires in 1 hour'],
  [now + hour + 1, 'Expires in 2 hours'],
  [now, 'Expires in 0 hours'],
])('invite deadline %s reads %s', (timestamp, label) => {
  expect(inviteExpiryLabel(timestamp, now)).toBe(label);
});
