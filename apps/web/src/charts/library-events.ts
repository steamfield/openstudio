/** Broadcasts library updates between tabs over the shared BroadcastChannel. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import type { StoreLocation } from '@openstudio/library/location';

/** Channel name shared by library refresh notices and chart-lock flush messages. */
export const LIBRARY_CHANNEL = 'openstudio.library';

type LibraryMessage =
  | {
      type: 'changed';
      id: string;
      revision: number | null;
      change?: { by: string; changes: ReplyChange[] };
    }
  | { type: 'open'; id: string; tab: string }
  | { type: 'reconnected' }
  | { type: 'folder-changed' };
const sender = crypto.randomUUID();
const localListeners = new Set<(message: LibraryMessage) => void>();

function announce(message: LibraryMessage, broadcast = true): void {
  for (const listener of localListeners) {
    try {
      listener(message);
    } catch (error) {
      console.error('Could not deliver the library change in this tab.', error);
    }
  }
  if (!broadcast || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(LIBRARY_CHANNEL);
    try {
      channel.postMessage({ ...message, sender });
    } finally {
      channel.close();
    }
  } catch (error) {
    console.warn('Could not announce the library change.', error);
  }
}

/** Announces a landed write, including in this tab. Unknown revisions use null. */
export function announceLibraryChange(id: string, revision: number | null = null): void {
  announce({ type: 'changed', id, revision });
}

/** Delivers an editor write locally; folder writes reach other tabs through the stream. */
export function announceChartWrite(
  id: string,
  revision: number | null,
  location: StoreLocation,
): void {
  const broadcast = location.kind !== 'folder';
  announce({ type: 'changed', id, revision }, broadcast);
}

/** Tells every tab that the folder server is answering again. */
export function announceStoreReconnect(): void {
  announce({ type: 'reconnected' });
}

function subscribe(listener: (message: LibraryMessage) => void): () => void {
  localListeners.add(listener);
  const channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(LIBRARY_CHANNEL);
  const handleMessage = ({ data }: MessageEvent<unknown>): void => {
    if (!data || typeof data !== 'object' || !('type' in data)) return;
    if ('sender' in data && data.sender === sender) return;
    const revision = 'revision' in data ? data.revision : null;
    if (data.type === 'reconnected') listener({ type: 'reconnected' });
    else if (
      data.type === 'changed' &&
      'id' in data &&
      typeof data.id === 'string' &&
      (revision === null ||
        (typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0))
    ) {
      listener({
        type: 'changed',
        id: data.id,
        revision,
      });
    }
  };
  channel?.addEventListener('message', handleMessage);
  return () => {
    localListeners.delete(listener);
    channel?.removeEventListener('message', handleMessage);
    channel?.close();
  };
}

/** Subscribes to changes, ignoring the chart-lock flush messages on this channel. */
export function onLibraryChange(
  listener: (id: string, revision: number | null) => void,
): () => void {
  return subscribe((message) => {
    if (message.type === 'changed') listener(message.id, message.revision);
  });
}

/** Subscribes to successful stream reconnections, including in the stream's tab. */
export function onStoreReconnect(listener: () => void): () => void {
  return subscribe((message) => {
    if (message.type === 'reconnected') listener();
  });
}

/** Notifies only this tab; another tab may already be serving the new folder. */
export function announceFolderChanged(): void {
  announce({ type: 'folder-changed' }, false);
}

export function onFolderChanged(listener: () => void): () => void {
  return subscribe((message) => {
    if (message.type === 'folder-changed') listener();
  });
}
