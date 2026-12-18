/** Coordinates the chart and theme stores for the application. */
import { FOLDER_CHANGED_MESSAGE } from '@openstudio/library/errors';
import { served } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { bootstrapLibrary } from '../charts/bootstrap';
import { startEventsStream } from '../charts/events-stream';
import { announceFolderChanged, onFolderChanged, onLibraryChange } from '../charts/library-events';
import { openSessionOwner, type SessionOwner } from '../opendata/pending-owner';
import { forgetPendingRequest, forgetPendingSearches } from '../opendata/pending-request';
import { Button, Notice } from '../ui';

type LibraryStore = Awaited<ReturnType<typeof bootstrapLibrary>> & {
  /** Who this page's private data searches belong to; null when that cannot be verified. */
  pendingOwner: SessionOwner | null;
};

const StoreContext = createContext<LibraryStore | null>(null);

/** The full-page message for a library that could not be opened at all. */
function LibraryUnavailable() {
  return (
    <main className="type-body mx-auto grid max-w-160 justify-items-start gap-4 px-4 py-8">
      <p className="type-body-large">
        Your charts could not be opened. Reload the page to try again.
      </p>
      <Button variant="primary" onPress={() => location.reload()}>
        Reload
      </Button>
    </main>
  );
}

/** Opens the library before mounting its screens or the editor. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<LibraryStore | null>(null);
  const [updatedElsewhere, setUpdatedElsewhere] = useState(false);
  const [folderChanged, setFolderChanged] = useState(false);
  useEffect(
    () =>
      onFolderChanged(() => {
        forgetPendingSearches();
        setFolderChanged(true);
      }),
    [],
  );
  useEffect(() => {
    // Delete and restore both invalidate the draft, even when another tab did it.
    return onLibraryChange((id, revision) => {
      if (revision === null) forgetPendingRequest(id);
    });
  }, []);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    // A new window can inherit its opener's sessionStorage. A reload stays in the same tab.
    const navigation = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (window.opener && navigation?.type === 'navigate') forgetPendingSearches();
    void bootstrapLibrary({
      onFolderChange: () => {
        if (active) announceFolderChanged();
      },
      onVersionChange: () => {
        if (active) setUpdatedElsewhere(true);
      },
    })
      .then(async (result) => {
        // Before any screen renders, so none can show another owner's search.
        const pendingOwner = await openSessionOwner(result);
        return { ...result, pendingOwner };
      })
      .then(
        (result) => {
          if (active) setLibrary(result);
        },
        // A guard: openStore falls back to memory and later steps are caught, so no known state gets here.
        (cause: unknown) => {
          console.error('Could not open the chart library.', cause);
          if (active) setFailed(true);
        },
      );
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!library || !served(library.location) || !library.token) return;
    return startEventsStream({
      location: library.location,
      token: library.token,
      fetch: globalThis.fetch.bind(globalThis),
    });
  }, [library]);
  const content = failed ? (
    <LibraryUnavailable />
  ) : !library ? (
    <p className="type-body">Opening your charts</p>
  ) : (
    <StoreContext.Provider value={library}>{children}</StoreContext.Provider>
  );
  return (
    <div className="flex h-screen min-w-0 flex-col bg-canvas type-body text-ink">
      {folderChanged && (
        <section aria-label="Application notice" className="shrink-0 bg-canvas px-4">
          <Notice isLive={false} title={FOLDER_CHANGED_MESSAGE} />
        </section>
      )}
      {updatedElsewhere && (
        <section aria-label="Application notice" className="shrink-0 bg-canvas px-4">
          <Notice
            isLive={false}
            title="OpenStudio was updated in another tab. Reload to keep saving."
          />
        </section>
      )}
      <div className="relative min-h-0 flex-1 overflow-auto">{content}</div>
    </div>
  );
}

/**
 * Returns the active library, its location and any reason for falling back to memory.
 * @throws Error when called outside the store provider.
 */
export function useChartStore(): LibraryStore {
  const library = useContext(StoreContext);
  if (!library) throw new Error('The library needs a StoreProvider.');
  return library;
}

/** The theme store and the reason it is temporary, if any. */
export function useThemeStore(): { themes: ThemeStore; themesUnavailableReason: string | null } {
  const { themes, themesUnavailableReason } = useChartStore();
  return { themes, themesUnavailableReason };
}
