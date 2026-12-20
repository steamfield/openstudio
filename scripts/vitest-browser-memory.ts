/** Reclaims completed test pages before Chromium starts another file on a shared runner. */
import type { BrowserCommand } from 'vitest/node';

/** Vitest reuses renderers, whose discarded editor DOM otherwise accumulates between files. */
export const browserMemoryCommands = {
  collectBrowserMemory: (async ({ page }) => {
    await page.requestGC();
  }) satisfies BrowserCommand<[]>,
};

/**
 * Keep each slot's prebundled browser modules separate while concurrent servers start.
 * @throws {Error} When the slot is not a positive integer.
 */
export function browserCacheDir(base = 'node_modules/.vite'): string {
  const slot = process.env.OPENSTUDIO_VITEST_SLOT;
  if (slot === undefined) return base;
  if (!/^[1-9]\d*$/.test(slot)) throw new Error('Invalid Vitest runner slot.');
  return `${base}/slot-${slot}`;
}
