/** One served-store events connection per origin, handed between tabs by a Web Lock. */
import { StoreFolderChangedError } from '@openstudio/library/errors';
import { readChartEvents } from '@openstudio/library/events';
import type { StoreToken } from '@openstudio/library/http-store';
import { type StoreLocation, served } from '@openstudio/library/location';
import {
  announceChartOpen,
  announceFolderSettingsChanged,
  announceLibraryChange,
  announceProjectsChanged,
  announceStoreReconnect,
  onFolderChanged,
} from './library-events';

interface EventsStreamOptions {
  location: StoreLocation;
  token: StoreToken;
  fetch: typeof globalThis.fetch;
}

/** Starts the served-store stream; the returned cleanup cancels a held or waiting lock and retries. */
export function startEventsStream(options: EventsStreamOptions): () => void {
  if (!served(options.location)) return () => {};
  const locks = globalThis.navigator?.locks;
  if (!locks) return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wake: (() => void) | undefined;

  async function connect() {
    let delay = 1_000;
    let warned = false;
    while (!signal.aborted) {
      try {
        const rejected = options.token.currentToken();
        const response = await options.fetch('/_studio/v1/events', {
          headers: { 'X-OpenStudio-Token': rejected },
          signal,
        });
        if (response.status === 403) {
          await response.body?.cancel();
          await options.token.refreshToken(rejected, signal);
          throw new Error('OpenStudio refused the events token; retrying after refreshing it.');
        }
        if (!response.ok || !response.body) {
          await response.body?.cancel();
          throw new Error(`OpenStudio events request failed (HTTP ${response.status}).`);
        }
        if (signal.aborted) {
          await response.body.cancel();
          return;
        }
        announceStoreReconnect();
        const connectedAt = Date.now();
        let delivered = false;
        try {
          await readChartEvents(response.body, (event) => {
            if (signal.aborted) return;
            delivered = true;
            warned = false;
            if (event.type === 'projects') announceProjectsChanged();
            else if (event.type === 'folderSettings') announceFolderSettingsChanged();
            else if (event.type === 'open') announceChartOpen(event.id, event.tab);
            else announceLibraryChange(event.id, event.revision, event.change, event.editor);
          });
        } finally {
          if (delivered || Date.now() - connectedAt >= 20_000) {
            delay = 1_000;
            warned = false;
          }
        }
        throw new Error('OpenStudio events stream ended.');
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof StoreFolderChangedError) {
          stop();
          return;
        }
        if (!warned) console.warn('OpenStudio events disconnected; reconnecting.', error);
        warned = true;
      }
      if (signal.aborted) return;
      await new Promise<void>((resolve) => {
        wake = resolve;
        timer = setTimeout(resolve, delay);
      });
      wake = undefined;
      delay = Math.min(delay * 2, 5_000);
    }
  }

  const stop = () => {
    stopListening();
    controller.abort();
    clearTimeout(timer);
    wake?.();
  };
  const stopListening = onFolderChanged(stop);
  void locks.request('openstudio.events', { signal }, connect).catch((error: unknown) => {
    if (!signal.aborted) console.error('Could not hold the OpenStudio events lock.', error);
    stop();
  });
  return stop;
}
