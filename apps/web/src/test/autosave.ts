/** Puts autosave's delay under the test's control, so no test waits out the app's own timer. */

import { expect, onTestFinished, vi } from 'vitest';
import { AUTOSAVE_DELAY_MS } from '../editor/autosave';
import type { renderStudio } from './studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** The editor's save status in the top bar. */
export function saveStatus(studio: Pick<Studio, 'getByRole'>) {
  return studio.getByRole('banner').getByRole('status');
}

/**
 * Freezes timeouts so a pending autosave runs only when the test says, and keeps the page
 * visible so a hidden-tab flush cannot save early. Returns the visibility spy for tests that
 * hide the page themselves.
 */
export function holdAutosave() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  onTestFinished(() => {
    vi.useRealTimers();
    visibility.mockRestore();
  });
  return visibility;
}

/**
 * Drops the save `holdAutosave` is holding and lets the clock run again, so only another path
 * (pagehide, a retry) can save the edit. Every other timer scheduled while the clock was held is
 * dropped too, so call it only when that save is the one the test must rule out.
 */
export function dropHeldAutosave() {
  vi.useRealTimers();
}

/** Checks an edit is waiting to be saved, then lets autosave's delay pass at once. */
export async function runPendingAutosave(studio: Pick<Studio, 'getByRole'>) {
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saving$/);
  vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
}
