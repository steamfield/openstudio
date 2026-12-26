/**
 * Holds what the served folder's `openstudio.json` asks of new charts: its theme, canvas width and
 * chart height. The state lives outside React because operations and the editor's first state read
 * it too. A browser, demo or accounts library never starts it, so it stays empty there.
 */

import { sameJson } from '@openstudio/core/document';
import { DEFAULT_CHART_WIDTH } from '@openstudio/core/render-report/sizes';
import {
  type FolderSettingsState,
  NO_FOLDER_SETTINGS,
  readFolderSettingsState,
} from '@openstudio/library/folder-settings';
import { createServedRequest, type StoreToken } from '@openstudio/library/served-request';
import { useSyncExternalStore } from 'react';

/** The longest the library waits for the settings before it opens without them. */
const OPENING_WAIT_MS = 2_000;

/** What {@link startFolderSettings} needs from the opened folder. */
export interface FolderSettingsSource {
  /** The page's origin, which serves the folder. */
  origin: string;
  /** The credential the chart store uses, so both refresh it together. */
  token: StoreToken;
  fetch: typeof globalThis.fetch;
  /** Calls `refetch` when the settings may have changed. Returns the unsubscribe. */
  onStale(refetch: () => void): () => void;
}

/** A folder's settings being followed. */
export interface FollowedSettings {
  /** Settles once the first answer is in, has failed or is taking too long. Never rejects. */
  opened: Promise<void>;
  /** Stops following and empties the state. */
  stop(): void;
}

let current: FolderSettingsState = NO_FOLDER_SETTINGS;
const listeners = new Set<() => void>();

function publish(next: FolderSettingsState): void {
  // A reconnect usually brings the same settings; nothing should redraw for those.
  if (sameJson(current, next)) return;
  // Readers compare the theme by reference, so an unchanged one keeps its object.
  current = sameJson(current.theme, next.theme) ? { ...next, theme: current.theme } : next;
  for (const listener of [...listeners]) listener();
}

/** The open folder's settings, or none for any other library. */
export function currentFolderSettings(): FolderSettingsState {
  return current;
}

/** The width a chart's canvas starts at and resets to, in pixels. */
export function startingChartWidth(): number {
  return current.settings.width ?? DEFAULT_CHART_WIDTH;
}

/** Calls `listener` after the settings change. Returns the unsubscribe. */
export function onFolderSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The open folder's settings, redrawing the component when they change. */
export function useFolderSettings(): FolderSettingsState {
  return useSyncExternalStore(onFolderSettings, currentFolderSettings);
}

/** Settles with `work`, or after {@link OPENING_WAIT_MS} when it is slower. */
function atMostOpeningWait(work: Promise<void>): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, OPENING_WAIT_MS);
    void work.finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * Loads the folder's settings and loads them again whenever they may have changed. A failed read
 * keeps the last settings and warns once until a read succeeds.
 */
export function startFolderSettings(source: FolderSettingsSource): FollowedSettings {
  const { request, readJson } = createServedRequest(source.origin, source);
  let active = true;
  let sent = 0;
  let answered = 0;
  let warned = false;

  async function load(): Promise<void> {
    const order = ++sent;
    try {
      const state = readFolderSettingsState(await readJson(await request('/folder-settings')));
      // A slow answer must not replace a newer one.
      if (!active || order < answered) return;
      answered = order;
      warned = false;
      publish(state);
    } catch (cause) {
      if (!active || warned) return;
      warned = true;
      console.warn("Could not read this folder's settings.", cause);
    }
  }

  const stopListening = source.onStale(() => void load());
  return {
    opened: atMostOpeningWait(load()),
    stop() {
      active = false;
      stopListening();
      publish(NO_FOLDER_SETTINGS);
    },
  };
}
