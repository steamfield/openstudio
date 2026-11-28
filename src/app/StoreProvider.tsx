import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { bootstrapLibrary } from '../charts/bootstrap';

type LibraryStore = Awaited<ReturnType<typeof bootstrapLibrary>>;

const StoreContext = createContext<LibraryStore | null>(null);

/** Opens the library before mounting its screens or the editor. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<LibraryStore | null>(null);
  useEffect(() => {
    let active = true;
    void bootstrapLibrary().then((result) => {
      if (active) setLibrary(result);
    });
    return () => {
      active = false;
    };
  }, []);
  if (!library) return <p className="type-body">Opening your charts</p>;
  return <StoreContext.Provider value={library}>{children}</StoreContext.Provider>;
}

/** The active library store and the reason for falling back to memory, if any. */
export function useChartStore(): LibraryStore {
  const library = useContext(StoreContext);
  if (!library) throw new Error('The library needs a StoreProvider.');
  return library;
}
