/**
 * Opens this browser's own chart and theme libraries beside a server library, and lists the charts
 * that are not in Trash. The page's active store is the server's, so these are opened separately.
 */
import type { ChartMeta } from '@openstudio/library/types';
import { useCallback, useEffect, useState } from 'react';
import { openBrowserStore } from '../../store/open-store';
import { openThemeStore } from '../../store/open-theme-store';
import type { LibrarySide } from './move-chart';

/** The browser library's loading state. */
export type BrowserLibrary =
  | { status: 'loading' }
  /** Storage could not open; `reason` is the store's own sentence. */
  | { status: 'unavailable'; reason: string }
  | { status: 'failed' }
  | { status: 'ready'; side: LibrarySide; charts: ChartMeta[] };

async function openBrowserLibrary(): Promise<BrowserLibrary> {
  const [{ store, unavailableReason }, { themes, themesUnavailableReason }] = await Promise.all([
    openBrowserStore(),
    openThemeStore(),
  ]);
  const reason = unavailableReason ?? themesUnavailableReason;
  if (reason !== null) return { status: 'unavailable', reason };
  const charts = (await store.list()).filter((chart) => chart.deletedAt === undefined);
  return { status: 'ready', side: { charts: store, themes }, charts };
}

/** Loads the browser's charts on mount, and again after `reload` for Try again. */
export function useBrowserLibrary() {
  const [library, setLibrary] = useState<BrowserLibrary>({ status: 'loading' });
  const loading = library.status === 'loading';
  useEffect(() => {
    if (!loading) return;
    let active = true;
    void openBrowserLibrary().then(
      (opened) => {
        if (active) setLibrary(opened);
      },
      (cause: unknown) => {
        console.error('Could not read the charts in this browser.', cause);
        if (active) setLibrary({ status: 'failed' });
      },
    );
    return () => {
      active = false;
    };
  }, [loading]);
  const reload = useCallback(() => setLibrary({ status: 'loading' }), []);
  return { library, reload };
}
