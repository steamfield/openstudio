import { afterEach, expect, it, vi } from 'vitest';
import { claimChart } from '../charts/chart-lock';

/** Node's real lock manager, except that every `steal` request is refused. */
function locksRefusingSteal(refusal: Error): LockManager {
  function request(
    name: string,
    options: LockOptions,
    callback: LockGrantedCallback<unknown>,
  ): Promise<unknown> {
    if (options.steal) return Promise.reject(refusal);
    return navigator.locks.request(name, options, callback);
  }
  return { request, query: () => navigator.locks.query() } as LockManager;
}

const openChannels: BroadcastChannel[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  while (openChannels.length > 0) openChannels.pop()?.close();
});

function channel(name: string): BroadcastChannel {
  const opened = new BroadcastChannel(name);
  openChannels.push(opened);
  return opened;
}

it('a failed Take over keeps the viewer waiting, so the owner closing still promotes it', async () => {
  const id = `chart-${crypto.randomUUID()}`;
  const channelName = `openstudio.lock.test.${crypto.randomUUID()}`;
  const refusal = new DOMException('Steal refused.', 'NotSupportedError');
  const locks = locksRefusingSteal(refusal);
  const owner = await claimChart(id, { locks, channel: channel(channelName) });
  const viewer = await claimChart(id, { locks, channel: channel(channelName) });
  const gained = vi.fn();
  viewer.onGained(gained);
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await expect(viewer.takeOver()).rejects.toBe(refusal);
    expect(viewer.role).toBe('viewer');
    expect(owner.role).toBe('owner');
    // The caller of takeOver reports the refusal, so the claim logs nothing itself.
    expect(errorLog).not.toHaveBeenCalled();

    owner.release();
    await expect.poll(() => gained.mock.calls.length).toBe(1);
    expect(viewer.role).toBe('owner');
  } finally {
    viewer.release();
    owner.release();
  }
});
