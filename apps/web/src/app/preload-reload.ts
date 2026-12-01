/** Limits automatic recovery from stale deployment chunks to one reload per session. */

const RELOADED = 'openstudio-preload-reloaded';

/**
 * Reloads once after a Vite import failure, recording the guard before navigating.
 * If session storage is unavailable, leaves recovery to the surface's retry button.
 * @throws {unknown} When the supplied reload function fails.
 */
export function reloadAfterPreloadError(
  storage: () => Pick<Storage, 'getItem' | 'setItem'>,
  reload: () => void,
): void {
  try {
    const session = storage();
    if (session.getItem(RELOADED) !== null) return;
    session.setItem(RELOADED, '1');
  } catch (cause) {
    console.warn('Could not guard a reload after an editor import failure.', cause);
    return;
  }
  reload();
}
