import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimChart, isChartOwnedElsewhere } from '../charts/chart-lock';

interface LockEntry {
  name: string;
  mode: LockMode;
  clientId: string;
  callback: LockGrantedCallback<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  aborted: boolean;
}

const abortError = (message: string) => new DOMException(message, 'AbortError');

/** In-memory Web Locks fake supporting ifAvailable, steal, signal, wait queues and query. */
function createFakeLockManager(): LockManager {
  const held = new Map<string, LockEntry>();
  const pending = new Map<string, LockEntry[]>();
  let nextClient = 0;

  function promoteNext(name: string): void {
    const queue = pending.get(name);
    if (!queue) return;
    while (queue.length > 0) {
      const next = queue.shift()!;
      if (!next.aborted) {
        grant(next);
        return;
      }
    }
    pending.delete(name);
  }

  function grant(entry: LockEntry): void {
    held.set(entry.name, entry);
    const lock: Lock = { name: entry.name, mode: entry.mode };
    queueMicrotask(() => {
      if (held.get(entry.name) !== entry) return;
      const settle = (fn: (v: unknown) => void) => (value: unknown) => {
        if (held.get(entry.name) !== entry) return;
        held.delete(entry.name);
        fn(value);
        promoteNext(entry.name);
      };
      Promise.resolve()
        .then(() => entry.callback(lock))
        .then(settle(entry.resolve), settle(entry.reject));
    });
  }

  function request(
    name: string,
    optionsOrCallback: LockOptions | LockGrantedCallback<unknown>,
    maybeCallback?: LockGrantedCallback<unknown>,
  ): Promise<unknown> {
    const options: LockOptions = typeof optionsOrCallback === 'function' ? {} : optionsOrCallback;
    const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback!;
    const mode: LockMode = options.mode ?? 'exclusive';

    if (options.signal?.aborted) {
      return Promise.reject(options.signal.reason ?? abortError('The lock request is aborted.'));
    }
    if (options.ifAvailable && held.has(name)) {
      return Promise.resolve().then(() => callback(null));
    }

    return new Promise((resolve, reject) => {
      const entry: LockEntry = {
        name,
        mode,
        clientId: `client-${++nextClient}`,
        callback,
        resolve,
        reject,
        aborted: false,
      };
      if (options.steal) {
        const previous = held.get(name);
        if (previous) {
          held.delete(name);
          previous.reject(abortError('Lock broken by another request with the "steal" option.'));
        }
        grant(entry);
        return;
      }
      if (!held.has(name)) {
        grant(entry);
        return;
      }
      const queue = pending.get(name) ?? [];
      queue.push(entry);
      pending.set(name, queue);
      options.signal?.addEventListener(
        'abort',
        () => {
          entry.aborted = true;
          const idx = queue.indexOf(entry);
          if (idx >= 0) queue.splice(idx, 1);
          reject(options.signal?.reason ?? abortError('The lock request is aborted.'));
        },
        { once: true },
      );
    });
  }

  async function query(): Promise<LockManagerSnapshot> {
    const toInfo = ({ name, mode, clientId }: LockEntry) => ({ name, mode, clientId });
    return {
      held: [...held.values()].map(toInfo),
      pending: [...pending.values()]
        .flat()
        .filter((e) => !e.aborted)
        .map(toInfo),
    };
  }

  return { request, query } as LockManager;
}

async function waitForCondition(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for lock condition.');
}

describe('chart lock', () => {
  const openChannels: BroadcastChannel[] = [];
  const makeChannel = (name: string) => {
    const channel = new BroadcastChannel(name);
    openChannels.push(channel);
    return channel;
  };

  afterEach(() => {
    vi.useRealTimers();
    while (openChannels.length > 0) openChannels.pop()?.close();
  });

  it('grants ownership to the first claim and viewer mode to a second claim', async () => {
    const locks = createFakeLockManager();
    const name = `openstudio.lock.test.${crypto.randomUUID()}`;
    const first = await claimChart('chart-1', { locks, channel: makeChannel(name) });
    const second = await claimChart('chart-1', { locks, channel: makeChannel(name) });
    try {
      expect(first.role).toBe('owner');
      expect(second.role).toBe('viewer');
    } finally {
      second.release();
      first.release();
    }
  });

  it('promotes a waiting viewer when the owner releases the lock', async () => {
    const locks = createFakeLockManager();
    const name = `openstudio.lock.test.${crypto.randomUUID()}`;
    const first = await claimChart('chart-2', { locks, channel: makeChannel(name) });
    const second = await claimChart('chart-2', { locks, channel: makeChannel(name) });
    const gained = vi.fn();
    second.onGained(gained);
    try {
      expect(second.role).toBe('viewer');
      first.release();
      await waitForCondition(() => gained.mock.calls.length > 0);
      expect(gained).toHaveBeenCalledOnce();
      expect(second.role).toBe('owner');
    } finally {
      second.release();
    }
  });

  it('posts flush, waits for flushed, steals, and fires onLost after the flush resolves', async () => {
    const locks = createFakeLockManager();
    const name = `openstudio.lock.test.${crypto.randomUUID()}`;
    const observed: unknown[] = [];
    makeChannel(name).addEventListener('message', (event) => observed.push(event.data));

    const first = await claimChart('chart-3', { locks, channel: makeChannel(name) });
    const second = await claimChart('chart-3', { locks, channel: makeChannel(name) });
    const events: string[] = [];
    const finishFlush = Promise.withResolvers<void>();

    first.onFlushRequest(async () => {
      events.push('flush-start');
      await finishFlush.promise;
      events.push('flush-end');
    });
    first.onLost(() => events.push('lost'));

    try {
      const taking = second.takeOver();
      await waitForCondition(() => events.includes('flush-start'));
      expect(first.role).toBe('owner');
      expect(second.role).toBe('viewer');
      expect(events).toEqual(['flush-start']);

      finishFlush.resolve();
      await taking;
      await waitForCondition(() => events.includes('lost'));

      expect(second.role).toBe('owner');
      expect(first.role).toBe('viewer');
      expect(events).toEqual(['flush-start', 'flush-end', 'lost']);
      expect(observed).toEqual([
        { type: 'flush', id: 'chart-3' },
        { type: 'flushed', id: 'chart-3' },
      ]);
    } finally {
      second.release();
      first.release();
    }
  });

  it('steals ownership after 1 s when the owner does not reply to flush', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const locks = createFakeLockManager();
    const name = `openstudio.lock.test.${crypto.randomUUID()}`;
    const first = await claimChart('chart-4', { locks, channel: makeChannel(name) });
    const second = await claimChart('chart-4', { locks, channel: makeChannel(name) });
    const lost = vi.fn();
    first.onLost(lost);
    first.onFlushRequest(() => new Promise(() => {}));

    try {
      const taking = second.takeOver();
      await vi.advanceTimersByTimeAsync(999);
      expect(second.role).toBe('viewer');
      expect(first.role).toBe('owner');

      await vi.advanceTimersByTimeAsync(1);
      await taking;
      expect(second.role).toBe('owner');
      expect(first.role).toBe('viewer');
      expect(lost).toHaveBeenCalledOnce();
    } finally {
      second.release();
      first.release();
    }
  });

  it('reports whether a chart lock is held elsewhere', async () => {
    const locks = createFakeLockManager();
    const name = `openstudio.lock.test.${crypto.randomUUID()}`;
    expect(await isChartOwnedElsewhere('chart-5', locks)).toBe(false);
    const owner = await claimChart('chart-5', { locks, channel: makeChannel(name) });
    try {
      expect(await isChartOwnedElsewhere('chart-5', locks)).toBe(true);
      expect(await isChartOwnedElsewhere('other-chart', locks)).toBe(false);
    } finally {
      owner.release();
    }
    expect(await isChartOwnedElsewhere('chart-5', locks)).toBe(false);
    expect(await isChartOwnedElsewhere('chart-5', undefined)).toBe(false);
  });

  it('grants ownership to every claim when no lock manager is available', async () => {
    const name = `openstudio.lock.test.${crypto.randomUUID()}`;
    const first = await claimChart('chart-6', { locks: undefined, channel: makeChannel(name) });
    const second = await claimChart('chart-6', { locks: undefined, channel: makeChannel(name) });
    try {
      expect(first.role).toBe('owner');
      expect(second.role).toBe('owner');
    } finally {
      second.release();
      first.release();
    }
  });
});
