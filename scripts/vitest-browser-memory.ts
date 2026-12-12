/** Reclaims completed test pages before Chromium starts another file on a shared runner. */
import type { BrowserCommand } from 'vitest/node';

/** Vitest reuses renderers, whose discarded editor DOM otherwise accumulates between files. */
export const browserMemoryCommands = {
  collectBrowserMemory: (async ({ page }) => {
    await page.requestGC();
  }) satisfies BrowserCommand<[]>,
};
