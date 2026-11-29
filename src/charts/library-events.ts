/** Broadcasts library updates between tabs over the shared BroadcastChannel. */

/** Channel name shared by library refresh notices and chart-lock flush messages. */
export const LIBRARY_CHANNEL = 'openstudio.library';

function noop(): void {}

/**
 * Announces that chart `id` changed in the library so other open tabs can refresh.
 * Never throws: callers announce after a write has landed, so a channel the browser refuses
 * is logged as a warning instead of turning that write into a reported failure.
 */
export function announceLibraryChange(id: string): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(LIBRARY_CHANNEL);
    try {
      channel.postMessage({ type: 'changed', id });
    } finally {
      channel.close();
    }
  } catch (error) {
    console.warn('Could not announce the library change.', error);
  }
}

/**
 * Subscribes to library change notices posted by other tabs.
 * Ignores non-`changed` messages such as `flush` and `flushed` on the same channel.
 * Returns an unsubscribe function.
 */
export function onLibraryChange(listener: (id: string) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return noop;
  const channel = new BroadcastChannel(LIBRARY_CHANNEL);
  const handleMessage = (event: MessageEvent): void => {
    const data = event.data;
    if (
      data &&
      typeof data === 'object' &&
      data.type === 'changed' &&
      typeof data.id === 'string'
    ) {
      listener(data.id);
    }
  };
  channel.addEventListener('message', handleMessage);
  return () => {
    channel.removeEventListener('message', handleMessage);
    channel.close();
  };
}
