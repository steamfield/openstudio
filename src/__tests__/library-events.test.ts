import { afterEach, describe, expect, it, vi } from 'vitest';
import { announceLibraryChange, LIBRARY_CHANNEL, onLibraryChange } from '../charts/library-events';

async function waitFor<T>(check: () => T | undefined): Promise<T> {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    const value = check();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for BroadcastChannel delivery.');
}

async function drainChannel(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 30));
}

describe('library events', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('delivers a posted library change to a listener on another channel instance', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    try {
      announceLibraryChange('chart-42');
      await waitFor(() => (received.length === 1 ? received : undefined));
      expect(received).toEqual(['chart-42']);
    } finally {
      unsubscribe();
    }
  });

  it('ignores flush messages posted on the same channel', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    const sender = new BroadcastChannel(LIBRARY_CHANNEL);
    try {
      sender.postMessage({ type: 'flush', id: 'chart-42' });
      sender.postMessage({ type: 'flushed', id: 'chart-42' });
      await drainChannel();
      expect(received).toEqual([]);
      announceLibraryChange('chart-99');
      await waitFor(() => (received.length === 1 ? received : undefined));
      expect(received).toEqual(['chart-99']);
    } finally {
      sender.close();
      unsubscribe();
    }
  });

  it('stops delivering messages after unsubscribe', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    announceLibraryChange('chart-1');
    await waitFor(() => (received.length === 1 ? received : undefined));
    unsubscribe();
    announceLibraryChange('chart-2');
    await drainChannel();
    expect(received).toEqual(['chart-1']);
  });

  it('no-ops without throwing when BroadcastChannel is unavailable', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    expect(() => announceLibraryChange('chart-1')).not.toThrow();
    expect(() => unsubscribe()).not.toThrow();
    expect(received).toEqual([]);
  });
});
