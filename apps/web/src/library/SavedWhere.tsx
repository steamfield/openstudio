/** Says where this Studio keeps new charts. */

import type { JSX } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { storeWords } from '../charts/store-words';

/**
 * The sentence under a new-chart surface that names the library's location. Draws nothing in a
 * browser that keeps no charts, where the standing notice says so instead.
 */
export function SavedWhere(): JSX.Element | null {
  const { location, unavailableReason } = useChartStore();
  if (unavailableReason) return null;
  const words = storeWords(location);
  return (
    <p className="type-caption text-muted wrap-anywhere">
      {location.kind === 'browser'
        ? 'Charts are saved in this browser as you work. Back up your library before clearing browser data.'
        : location.kind === 'server'
          ? `Charts are saved on ${location.host} as you work. ${words.dataPrivacy}`
          : `Charts are saved in ${location.path.replace(/\/$/, '')}/charts as you work. ${words.dataPrivacy}`}
    </p>
  );
}
