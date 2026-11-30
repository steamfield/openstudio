import { afterEach, describe, expect, it, vi } from 'vitest';
import { announceLibraryChange, LIBRARY_CHANNEL, onLibraryChange } from './library-events';

describe('library events', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('delivers a posted library change to a listener on another channel instance', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    try {
      announceLibraryChange('chart-42');
      await vi.waitFor(() => expect(received).toEqual(['chart-42']));
    } finally {
      unsubscribe();
    }
  });

  it('ignores flush messages posted on the same channel', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    const sender = new BroadcastChannel(LIBRARY_CHANNEL);
    try {
      // Messages from one channel arrive in order, so once the trailing change shows up the
      // flush messages ahead of it have already been delivered and ignored.
      sender.postMessage({ type: 'flush', id: 'chart-42' });
      sender.postMessage({ type: 'flushed', id: 'chart-42' });
      sender.postMessage({ type: 'changed', id: 'chart-99' });
      await vi.waitFor(() => expect(received).toEqual(['chart-99']));
    } finally {
      sender.close();
      unsubscribe();
    }
  });

  it('stops delivering messages after unsubscribe', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    const probed: string[] = [];
    const stopProbe = onLibraryChange((id) => probed.push(id));
    try {
      announceLibraryChange('chart-1');
      await vi.waitFor(() => expect(received).toEqual(['chart-1']));
      unsubscribe();
      // The probe listens on a later channel, so seeing chart-2 there means it was
      // already offered to the unsubscribed listener.
      announceLibraryChange('chart-2');
      await vi.waitFor(() => expect(probed).toEqual(['chart-1', 'chart-2']));
      expect(received).toEqual(['chart-1']);
    } finally {
      stopProbe();
    }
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
