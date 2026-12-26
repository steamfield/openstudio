/** Connects a served folder's settings to its theme store and to the lists that show themes. */

import type { StoreToken } from '@openstudio/library/http-store';
import type { StoreLocation } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { onFolderSettingsChanged, onStoreReconnect } from '../charts/library-events';
import {
  currentFolderSettings,
  type FollowedSettings,
  onFolderSettings,
  startFolderSettings,
} from '../store/folder-settings';
import { withFolderTheme } from '../store/folder-theme-store';
import { announceThemeChange } from '../themes/theme-events';

/** A folder library's theme store, with its settings being followed. */
export interface FolderLibrary extends FollowedSettings {
  themes: ThemeStore;
}

/** Tells every theme list when the folder's theme is replaced, added or gone. */
function announceFolderThemes(): () => void {
  let theme = currentFolderSettings().theme;
  return onFolderSettings(() => {
    const next = currentFolderSettings().theme;
    if (next === theme) return;
    const ids = new Set([theme?.id, next?.id]);
    theme = next;
    for (const id of ids) if (id !== undefined) announceThemeChange({ type: 'themeChanged', id });
    announceThemeChange({ type: 'defaultChanged' });
  });
}

function onSettingsStale(refetch: () => void): () => void {
  const stopChanges = onFolderSettingsChanged(refetch);
  // Events sent while the page was disconnected are lost.
  const stopReconnects = onStoreReconnect(refetch);
  return () => {
    stopChanges();
    stopReconnects();
  };
}

/**
 * Follows the settings of a served folder. Null for a browser, demo or accounts library, which has
 * none. Call it after `enterLibrary`, whose name the subscriptions use.
 */
export function openFolderLibrary(library: {
  location: StoreLocation;
  token?: StoreToken | null;
  themes: ThemeStore;
}): FolderLibrary | null {
  if (library.location.kind !== 'folder' || !library.token) return null;
  const stopAnnouncing = announceFolderThemes();
  const followed = startFolderSettings({
    origin: globalThis.location.origin,
    token: library.token,
    fetch: globalThis.fetch.bind(globalThis),
    onStale: onSettingsStale,
  });
  return {
    opened: followed.opened,
    themes: withFolderTheme(library.themes, currentFolderSettings),
    stop() {
      stopAnnouncing();
      followed.stop();
    },
  };
}
