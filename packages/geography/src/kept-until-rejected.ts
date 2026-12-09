/**
 * A cache of one promise per key that forgets a promise once it rejects, so a build that failed
 * (a chunk that did not load) is tried again on the next call. Pure apart from the cache it keeps.
 */

/**
 * `build` with its promise kept per key: every call for a key gets the same promise once started,
 * until that promise rejects. The caller still sees the rejection.
 */
export function keptUntilRejected<K, V>(build: (key: K) => Promise<V>): (key: K) => Promise<V> {
  const kept = new Map<K, Promise<V>>();
  return (key) => {
    const started = kept.get(key);
    if (started) return started;
    const building = build(key);
    kept.set(key, building);
    // Only the cache's copy of the promise is handled here; the caller still sees the rejection.
    building.catch(() => kept.delete(key));
    return building;
  };
}
