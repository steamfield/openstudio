/** Browser-side wrapper for the web-browser project's reduced-motion media command. */
import { onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';

declare module 'vitest/browser' {
  interface BrowserCommands {
    /** Emulates `prefers-reduced-motion`; `null` returns to the browser's own setting. */
    emulateReducedMotion(reducedMotion: 'reduce' | 'no-preference' | null): Promise<void>;
  }
}

/**
 * Makes the page report `prefers-reduced-motion: reduce` to `matchMedia` and CSS media rules
 * alike, until the current test finishes.
 */
export async function emulateReducedMotion(): Promise<void> {
  onTestFinished(() => commands.emulateReducedMotion(null));
  await commands.emulateReducedMotion('reduce');
}
