import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { bootstrapLibrary } from '../charts/bootstrap';
import { startEventsStream } from '../charts/events-stream';
import { readDocumentServerTag } from '../store/server-tag';
import type { ThemeStore } from '../store/theme-types';
import { Button, Notice } from '../ui';

type LibraryStore = Awaited<ReturnType<typeof bootstrapLibrary>>;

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
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void bootstrapLibrary({
      onVersionChange: () => {
        if (active) setUpdatedElsewhere(true);
      },
    }).then(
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
    if (library?.location.kind !== 'folder') return;
    const { tag } = readDocumentServerTag();
    if (!tag) return;
    return startEventsStream({
      location: library.location,
      token: tag.token,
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
      {updatedElsewhere && (
        <section aria-label="Application notice" className="shrink-0 bg-canvas px-4">
          <Notice
            isLive={false}
            title="OpenStudio was updated in another tab. Reload to keep saving."
          />
        </section>
      )}
      <div className="min-h-0 flex-1 overflow-auto">{content}</div>
    </div>
  );
}

/** The active library store, its location, and any reason for falling back to memory. */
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
