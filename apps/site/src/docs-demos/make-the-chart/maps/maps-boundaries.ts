/**
 * The US states boundaries the maps walkthrough draws on, loaded on demand through the site's map
 * seam and kept once loaded, so a render can read them synchronously. Until they load the
 * walkthrough shows its table (the island stays hidden while it measures, which waits for them);
 * the server render never has them, and neither does the first client render, so the two agree.
 */
import { type LoadedGeography, loadBoundaries } from '../../../lib/studio-map';
import { MAP_SET } from './maps-script';

let loaded: LoadedGeography | null = null;
let loading: Promise<LoadedGeography> | null = null;

/** The US states once a load has finished in this page, or null. */
export function loadedStates(): LoadedGeography | null {
  return loaded;
}

/**
 * Loads the US states once; later calls share the load. A failed load is forgotten, so the next
 * call tries again.
 * @throws {GeographyLoadError} When the set's file fails to load; its message says to try again.
 */
export function loadStates(): Promise<LoadedGeography> {
  loading ??= loadBoundaries(MAP_SET).then(
    (states) => {
      loaded = states;
      return states;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}
