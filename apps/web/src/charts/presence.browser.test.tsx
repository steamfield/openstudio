import { expect, it, onTestFinished, vi } from 'vitest';
import { startPresence } from './presence';

it('stops reporting, and sends no withdrawal, when a refused token cannot be refreshed', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const requests: { method: string | undefined; token: string | null; keepalive: boolean }[] = [];
  const refreshes: string[] = [];
  const refreshed = Promise.withResolvers<void>();
  const presence = startPresence({
    token: {
      currentToken: () => 'expired',
      refreshToken: async (rejected) => {
        refreshes.push(rejected);
        refreshed.resolve();
        return null;
      },
    },
    fetch: async (_input, init) => {
      requests.push({
        method: init?.method,
        token: new Headers(init?.headers).get('X-OpenStudio-Token'),
        keepalive: init?.keepalive ?? false,
      });
      return new Response(null, { status: 403 });
    },
    chart: () => 'chart-1',
    open: () => {},
  });
  onTestFinished(presence.stop);
  await refreshed.promise;
  await vi.advanceTimersByTimeAsync(60_000);
  presence.report();
  presence.stop();
  await vi.advanceTimersByTimeAsync(0);
  expect({ requests, refreshes }).toEqual({
    requests: [{ method: 'PUT', token: 'expired', keepalive: false }],
    refreshes: ['expired'],
  });
});
