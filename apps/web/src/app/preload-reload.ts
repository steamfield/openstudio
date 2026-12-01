/** Recovers stale deployment chunks without reloading offline or in a loop. */

const RELOADED = 'openstudio-preload-reloaded';
const RELOAD_WINDOW_MS = 60_000;

/**
 * Reloads after an online Vite import failure unless a reload happened in the last minute.
 * Records the timestamp before navigating; unavailable storage leaves recovery local.
 * @throws {unknown} When a supplied online, clock or reload function fails.
 */
export function reloadAfterPreloadError(
  storage: () => Pick<Storage, 'getItem' | 'setItem'>,
  reload: () => void,
  isOnline: () => boolean,
  now: () => number = Date.now,
): void {
  if (!isOnline()) return;
  const currentTime = now();
  try {
    const session = storage();
    const storedStamp = session.getItem(RELOADED);
    const stamp = Number(storedStamp);
    if (storedStamp !== null && Number.isFinite(stamp) && currentTime - stamp <= RELOAD_WINDOW_MS)
      return;
    session.setItem(RELOADED, String(currentTime));
  } catch (cause) {
    console.warn('Could not guard a reload after an editor import failure.', cause);
    return;
  }
  reload();
}

/**
 * Installs Vite import-failure recovery and returns a function that removes the listener.
 * Leaves the event uncanceled so Vite rejects the import for the local error boundary.
 * @throws {unknown} When registering the listener fails.
 */
export function installPreloadReload(
  target: Window,
  reload: () => void = () => target.location.reload(),
  isOnline: () => boolean = () => target.navigator.onLine,
  now: () => number = Date.now,
): () => void {
  const onPreloadError = () =>
    reloadAfterPreloadError(() => target.sessionStorage, reload, isOnline, now);
  target.addEventListener('vite:preloadError', onPreloadError);
  return () => target.removeEventListener('vite:preloadError', onPreloadError);
}
