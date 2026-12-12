/** Verifies session expiry boundaries and timer cleanup through the stream registry. */
import { afterEach, expect, jest, test } from 'bun:test';
import { createStreamRegistry } from '../../src/accounts/streams';

afterEach(() => jest.useRealTimers());

test('a thirty-day stream survives the timer limit and ends at its expiry', () => {
  jest.useFakeTimers();
  let now = 0;
  const registry = createStreamRegistry(() => now);
  const closed: string[] = [];
  const expiresAt = 30 * 86_400_000;
  registry.register({ userId: 'ada', sessionId: 'browser', startedAt: 0, expiresAt }, () => {
    closed.push('browser');
  });
  now = 2_147_483_647;
  jest.advanceTimersByTime(now);
  expect(closed).toEqual([]);
  now = expiresAt;
  jest.advanceTimersByTime(expiresAt - 2_147_483_647);
  expect(closed).toEqual(['browser']);
});

test('disconnect and sign-out clear expiry callbacks instead of closing streams again', () => {
  jest.useFakeTimers();
  let now = 0;
  const registry = createStreamRegistry(() => now);
  const closed: string[] = [];
  const disconnected = registry.register(
    { userId: 'ada', sessionId: 'first', startedAt: 0, expiresAt: 10 },
    () => {
      closed.push('first');
    },
  );
  registry.register({ userId: 'ada', sessionId: 'second', startedAt: 0, expiresAt: 10 }, () => {
    closed.push('second');
  });
  disconnected();
  registry.closeSession('second');
  now = 10;
  jest.advanceTimersByTime(10);
  expect(closed).toEqual(['second']);
});

test('a session already expired when its check finishes never holds a stream', () => {
  const registry = createStreamRegistry(() => 10);
  const closed: string[] = [];
  for (const expiresAt of [9, 10]) {
    registry.register(
      { userId: 'ada', sessionId: String(expiresAt), startedAt: 0, expiresAt },
      () => {
        closed.push(String(expiresAt));
      },
    );
  }
  expect(closed).toEqual(['9', '10']);
});
