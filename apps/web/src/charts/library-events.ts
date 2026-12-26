/** Broadcasts library updates between tabs on the same library over a BroadcastChannel. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { type ChartPerson, isChartPerson } from '@openstudio/library/chart-person';
import { type StoreLocation, served } from '@openstudio/library/location';
import { scopedName } from '../store/library-scope';

/** Channel name shared by library refresh notices and chart-lock flush messages, before scoping. */
export const LIBRARY_CHANNEL = 'openstudio.library';

type LibraryMessage =
  | {
      type: 'changed';
      id: string;
      revision: number | null;
      change?: { by: string; changes: ReplyChange[] };
      editor?: ChartPerson;
    }
  | { type: 'open'; id: string; tab: string }
  | { type: 'projects' }
  | { type: 'folderSettings' }
  | { type: 'reconnected' }
  | { type: 'folder-changed' };
const sender = crypto.randomUUID();
/** The author and operations described by a server change. */
export type AgentChange = { by: string; changes: ReplyChange[] };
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
    const channel = new BroadcastChannel(scopedName(LIBRARY_CHANNEL));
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
export function announceLibraryChange(
  id: string,
  revision: number | null = null,
  change?: AgentChange,
  editor?: ChartPerson,
): void {
  announce({
    type: 'changed',
    id,
    revision,
    ...(change ? { change } : {}),
    ...(isChartPerson(editor) ? { editor } : {}),
  });
}

/** Relays a server open request to its intended tab, including the stream's tab. */
export function announceChartOpen(id: string, tab: string): void {
  announce({ type: 'open', id, tab });
}

/** Subscribes to server requests to open a chart in a specific tab. */
export function onChartOpen(listener: (id: string, tab: string) => void): () => void {
  return subscribe((message) => {
    if (message.type === 'open') listener(message.id, message.tab);
  });
}

function isAgentChange(value: unknown): value is AgentChange {
  return (
    isPlainObject(value) &&
    typeof value.by === 'string' &&
    Array.isArray(value.changes) &&
    value.changes.every(
      (change: unknown) =>
        isPlainObject(change) &&
        typeof change.label === 'string' &&
        typeof change.operation === 'string' &&
        /^[^.\s]+\.[^.\s]+$/.test(change.operation) &&
        (change.ref === undefined || typeof change.ref === 'string'),
    )
  );
}

/** Delivers an editor write locally; served writes reach other tabs through the stream. */
export function announceChartWrite(
  id: string,
  revision: number | null,
  location: StoreLocation,
): void {
  const broadcast = !served(location);
  announce({ type: 'changed', id, revision }, broadcast);
}

/** Tells every tab that the server is answering again. */
export function announceStoreReconnect(): void {
  announce({ type: 'reconnected' });
}

function subscribe(listener: (message: LibraryMessage) => void): () => void {
  localListeners.add(listener);
  const channel =
    typeof BroadcastChannel === 'undefined'
      ? null
      : new BroadcastChannel(scopedName(LIBRARY_CHANNEL));
  const handleMessage = ({ data }: MessageEvent<unknown>): void => {
    if (!data || typeof data !== 'object' || !('type' in data)) return;
    if ('sender' in data && data.sender === sender) return;
    const revision = 'revision' in data ? data.revision : null;
    if (data.type === 'projects' || data.type === 'folderSettings') listener({ type: data.type });
    else if (data.type === 'reconnected') listener({ type: 'reconnected' });
    else if (
      data.type === 'open' &&
      'id' in data &&
      typeof data.id === 'string' &&
      'tab' in data &&
      typeof data.tab === 'string'
    )
      listener({ type: 'open', id: data.id, tab: data.tab });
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
        ...('change' in data && isAgentChange(data.change) ? { change: data.change } : {}),
        ...('editor' in data && isChartPerson(data.editor) ? { editor: data.editor } : {}),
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
  listener: (
    id: string,
    revision: number | null,
    change?: AgentChange,
    editor?: ChartPerson,
  ) => void,
): () => void {
  return subscribe((message) => {
    if (message.type === 'changed')
      listener(message.id, message.revision, message.change, message.editor);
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

/** Subscribes to a local refusal to switch the served folder. */
export function onFolderChanged(listener: () => void): () => void {
  return subscribe((message) => {
    if (message.type === 'folder-changed') listener();
  });
}

/** Broadcast browser writes and relayed server events. Served actions get their own SSE echo. */
export function announceProjectsChanged(location?: StoreLocation): void {
  announce({ type: 'projects' }, !location || !served(location));
}

/** Subscribe to filing changes without invalidating an open editor's body or revision. */
export function onProjectsChanged(listener: () => void): () => void {
  return subscribe((message) => {
    if (message.type === 'projects') listener();
  });
}

/** Relays the server's notice that the folder's `openstudio.json` or its theme changed. */
export function announceFolderSettingsChanged(): void {
  announce({ type: 'folderSettings' });
}

/** Subscribes to changes of the folder's own settings. */
export function onFolderSettingsChanged(listener: () => void): () => void {
  return subscribe((message) => {
    if (message.type === 'folderSettings') listener();
  });
}
