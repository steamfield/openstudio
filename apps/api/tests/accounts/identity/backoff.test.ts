/** Exercises email pacing and address budgets with an injected clock. */
import { expect, test } from 'bun:test';
import { createBackoff } from '../../../src/accounts/backoff';

test('email failures have three free attempts, exponential waits, rounding and a cap', () => {
  let now = 0;
  const pacing = createBackoff(() => now);
  for (let n = 0; n < 3; n++) pacing.failed('DANA@example.org');
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'ok' });
  pacing.failed('dana@example.org');
  expect(pacing.check('DANA@example.org')).toEqual({ kind: 'wait', retryAfterSeconds: 5 });
  now = 1;
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'wait', retryAfterSeconds: 5 });
  now = 5000;
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'ok' });
  pacing.failed('dana@example.org');
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'wait', retryAfterSeconds: 10 });
  for (let n = 0; n < 20; n++) pacing.failed('dana@example.org');
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'wait', retryAfterSeconds: 900 });
  now += 900_000;
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'ok' });
});
test('email histories are independent, expire an hour after the last failure, and clear on success', () => {
  let now = 0;
  const pacing = createBackoff(() => now);
  for (let n = 0; n < 4; n++) pacing.failed('dana@example.org');
  expect([pacing.check('dana@example.org'), pacing.check('luis@example.org')]).toEqual([
    { kind: 'wait', retryAfterSeconds: 5 },
    { kind: 'ok' },
  ]);
  now = 3_599_999;
  pacing.failed('dana@example.org');
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'wait', retryAfterSeconds: 10 });
  now += 3_600_000;
  pacing.failed('dana@example.org');
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'ok' });
  for (let n = 0; n < 3; n++) pacing.failed('dana@example.org');
  pacing.succeeded('DANA@example.org');
  pacing.failed('dana@example.org');
  expect(pacing.check('dana@example.org')).toEqual({ kind: 'ok' });
});
test('a later email history expires on time after the first email expires', () => {
  let now = 0;
  const pacing = createBackoff(() => now);
  pacing.failed('first');
  now = 1000;
  for (let n = 0; n < 3; n++) pacing.failed('later');
  now = 3_600_000;
  pacing.check('first');
  now = 3_601_000;
  pacing.failed('later');
  expect(pacing.check('later')).toEqual({ kind: 'ok' });
});

test('an address gets 30 posts in a sliding ten minutes independently of email failures', () => {
  let now = 0;
  const pacing = createBackoff(() => now);
  expect(Array.from({ length: 30 }, () => pacing.formPosted('desk'))).toEqual(Array(30).fill(true));
  expect([pacing.formPosted('desk'), pacing.formPosted('other')]).toEqual([false, true]);
  for (let n = 0; n < 4; n++) pacing.failed('dana@example.org');
  expect(pacing.formPosted('other')).toBe(true);
  now = 600_000;
  expect(pacing.formPosted('desk')).toBe(true);
});
test('both maps evict the oldest key after ten thousand keys and prune expired histories', () => {
  let now = 0;
  const pacing = createBackoff(() => now);
  for (let n = 0; n < 4; n++) pacing.failed('old');
  for (let n = 0; n < 31; n++) pacing.formPosted('old');
  for (let n = 0; n < 10_000; n++) {
    pacing.failed(`email-${n}`);
    pacing.formPosted(`address-${n}`);
  }
  expect([pacing.check('old'), pacing.formPosted('old')]).toEqual([{ kind: 'ok' }, true]);
  now = 3_600_000;
  pacing.failed('email-9999');
  expect([pacing.check('email-9999'), pacing.formPosted('address-9999')]).toEqual([
    { kind: 'ok' },
    true,
  ]);
});

test('address budget releases only the posts that leave its sliding window', () => {
  let now = 0;
  const pacing = createBackoff(() => now);
  expect(pacing.formPosted('desk')).toBe(true);
  now = 300_000;
  expect(Array.from({ length: 29 }, () => pacing.formPosted('desk'))).toEqual(Array(29).fill(true));
  now = 599_999;
  expect(pacing.formPosted('other')).toBe(true);
  now = 600_000;
  expect(pacing.formPosted('desk')).toBe(true);
  expect(pacing.formPosted('desk')).toBe(false);
});
