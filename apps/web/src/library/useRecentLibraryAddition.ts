/** Follows the charts the author just duplicated or imported into the library's store. */

import type { ChartStore } from '@openstudio/library/types';
import { useCallback, useSyncExternalStore } from 'react';
import {
  dismissRecentLibraryAddition,
  type RecentLibraryAddition,
  readRecentLibraryAddition,
  subscribeRecentLibraryAddition,
} from '../charts/library-actions';

/** The store's recent addition, kept current, and a way to dismiss it. */
export function useRecentLibraryAddition(store: ChartStore): {
  addition: RecentLibraryAddition | null;
  dismiss(): void;
} {
  const addition = useSyncExternalStore(subscribeRecentLibraryAddition, () =>
    readRecentLibraryAddition(store),
  );
  const dismiss = useCallback(() => dismissRecentLibraryAddition(store), [store]);
  return { addition, dismiss };
}
