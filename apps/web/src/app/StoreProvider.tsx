import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { bootstrapLibrary } from '../charts/bootstrap';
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
  const content = failed ? (
    <LibraryUnavailable />
  ) : !library ? (
    <p className="type-body">Opening your charts</p>
  ) : (
    <StoreContext.Provider value={library}>{children}</StoreContext.Provider>
  );
  return (
    <>
      {updatedElsewhere && (
        <Notice
          isLive={false}
          title="OpenStudio was updated in another tab. Reload to keep saving."
        />
      )}
      {content}
    </>
  );
}

/** The active library store and the reason for falling back to memory, if any. */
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
