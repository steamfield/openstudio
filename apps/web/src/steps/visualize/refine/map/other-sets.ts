/**
 * The names indexes of the bundled sets other than a map's own, which the near-match search reads
 * so a place that is a real place elsewhere (Indiana beside World countries) gets no "Use" button.
 * Loaded on first ask, in the background: the match report never waits for them, and gains its
 * near matches once they arrive. A store for `useSyncExternalStore`.
 */
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type FeatureIndex,
} from '@openstudio/core/geography/types';

/** The other sets' indexes by the map's own set, once every one has loaded. */
const loaded = new Map<BundledGeographyId, readonly FeatureIndex[]>();
/** The sets whose others are loading now. */
const loading = new Set<BundledGeographyId>();
const listeners = new Set<() => void>();

/** Calls `listener` when another set's names finish loading; returns the unsubscribe. */
export function onOtherSetsLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The names indexes of every bundled set but `id`, the same array on every call once loaded;
 * undefined while they load, which starts them. A failed load is logged and left undefined until
 * a later ask tries again, so the report simply has no near matches.
 */
export function otherSets(id: BundledGeographyId): readonly FeatureIndex[] | undefined {
  const ready = loaded.get(id);
  if (ready || loading.has(id)) return ready;
  loading.add(id);
  const others = BUNDLED_GEOGRAPHY_IDS.filter((other) => other !== id);
  import('@openstudio/geography/names-index')
    .then(({ loadNamesIndex }) => Promise.all(others.map(loadNamesIndex)))
    .then(
      (indexes) => {
        loaded.set(id, indexes);
        for (const listener of listeners) listener();
      },
      (error: unknown) => {
        console.warn('Could not load the other sets’ names for near matches.', error);
      },
    )
    .finally(() => loading.delete(id));
  return undefined;
}
