/** One folder events connection per origin, handed between tabs by a Web Lock. */
import { readChartEvents } from '@openstudio/library/events';
import type { StoreLocation } from '@openstudio/library/location';
import { refreshServerTag } from '../store/server-tag';
import { announceLibraryChange, announceStoreReconnect } from './library-events';

interface EventsStreamOptions {
  location: StoreLocation;
  token: string;
  fetch: typeof globalThis.fetch;
}

/** Starts the folder stream; the returned cleanup cancels a held or waiting lock and retries. */
export function startEventsStream(options: EventsStreamOptions): () => void {
  if (options.location.kind !== 'folder') return () => {};
  const folder = options.location.path;
  const locks = globalThis.navigator?.locks;
  if (!locks) return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wake: (() => void) | undefined;
  let token = options.token;

  async function connect() {
    let delay = 1_000;
    let warned = false;
    while (!signal.aborted) {
      try {
        const response = await options.fetch('/_studio/v1/events', {
          headers: { 'X-OpenStudio-Token': token },
          signal,
        });
        if (response.status === 403) {
          await response.body?.cancel();
          const refreshed = await refreshServerTag(folder, options.fetch, signal);
          if (refreshed.status === 'different-folder') {
            console.error(
              'OpenStudio is serving a different folder; events for this tab have stopped.',
            );
            stop();
            return;
          }
          if (refreshed.status === 'ready') token = refreshed.tag.token;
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
          await readChartEvents(response.body, ({ id, revision }) => {
            if (signal.aborted) return;
            delivered = true;
            warned = false;
            announceLibraryChange(id, revision);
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
    controller.abort();
    clearTimeout(timer);
    wake?.();
  };
  void locks.request('openstudio.events', { signal }, connect).catch((error: unknown) => {
    if (!signal.aborted) console.error('Could not hold the OpenStudio events lock.', error);
    stop();
  });
  return stop;
}
