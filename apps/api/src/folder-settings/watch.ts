/** Tracks the two files behind a folder's live defaults, including replacements and retargeted links. */

import { realpath } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import {
  FOLDER_SETTINGS_FILE,
  FolderOnServerError,
  FolderSettingsError,
  type FolderSettingsState,
  NO_FOLDER_SETTINGS,
} from '@openstudio/library/folder-settings';
import { hasCode } from '../file-store/io';
import { folderFile, readFolderSettings } from './read';

/** Two looks see a save within a second, and an idle server stays cheap. */
const POLL_MS = 400;

/** The settings a running server serves and the changes its event streams follow. */
export interface LiveFolderSettings {
  current(): FolderSettingsState;
  subscribe(listener: () => void): () => void;
  close(): void;
}

function notify(listeners: Set<() => void>, onError: (error: unknown) => void) {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      onError(error);
    }
  }
}

async function stamp(root: string, name: string) {
  try {
    return await folderFile(root, name);
  } catch (error) {
    if (error instanceof FolderSettingsError) return error.message;
    throw error;
  }
}

async function versions(root: string, theme?: string) {
  return [await stamp(root, FOLDER_SETTINGS_FILE), theme && (await stamp(root, theme))];
}

async function refresh(root: string): Promise<FolderSettingsState> {
  try {
    return await readFolderSettings(root);
  } catch (error) {
    if (!(error instanceof FolderOnServerError)) throw error;
    return { ...NO_FOLDER_SETTINGS, problem: error.message };
  }
}

function changedFiles(root: string) {
  let last: Awaited<ReturnType<typeof versions>> | undefined;
  let pending = false;
  return async (theme?: string) => {
    const current = await versions(root, theme);
    if (!isDeepStrictEqual(last, current)) {
      last = current;
      pending = true;
      return false;
    }
    const changed = pending;
    pending = false;
    return changed;
  };
}

/**
 * Watches file identities and timestamps so a rename, missing directory or changed link needs no
 * watcher reattachment. Wait for two matching samples before publishing an editor's save.
 * @throws {FolderOnServerError} When the folder already names a server at startup.
 * @throws {Error} When the folder cannot be opened.
 */
export async function createFolderSettings(
  folder: string,
  { onError }: { onError: (error: unknown) => void },
): Promise<LiveFolderSettings> {
  const root = await realpath(folder);
  let state = await readFolderSettings(root);
  const listeners = new Set<() => void>();
  let closed = false;
  let timer: ReturnType<typeof setTimeout>;
  const changed = changedFiles(root);

  async function poll() {
    try {
      if (!(await changed(state.settings.theme)) || closed) return;
      const next = await refresh(root);
      if (closed || isDeepStrictEqual(state, next)) return;
      state = next;
      notify(listeners, onError);
    } catch (error) {
      // The chart watcher owns the grace period and exit message for a missing served folder.
      if (!closed && !hasCode(error, 'ENOENT')) onError(error);
    } finally {
      if (!closed) timer = setTimeout(poll, POLL_MS);
    }
  }

  void poll();
  return {
    current: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      listeners.clear();
    },
  };
}
