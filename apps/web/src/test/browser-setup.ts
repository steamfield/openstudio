/**
 * Gives every browser test page its own clipboard. The system clipboard is one per machine, so
 * two test files copying at once (an invite link and an agent token) read each other's text.
 * The app writes with `navigator.clipboard.writeText`; tests read what it wrote with
 * `navigator.clipboard.readText()`. Paste tests dispatch their own events (`clipboard.ts`) and
 * never use this.
 *
 * Also wires the faked network (`network/browser.ts`) for every browser test file.
 */
import { beforeEach } from 'vitest';
import { wireBrowserNetwork } from './network/browser';

wireBrowserNetwork();

let copied = '';

Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: {
    async writeText(text: string) {
      copied = String(text);
    },
    async readText() {
      return copied;
    },
  },
});

beforeEach(() => {
  copied = '';
});

// Classic scrollbars reserve a gutter on Linux; overlay scrollbars do not on macOS.
// Pin the canvas and grid's available width once for every browser test.
const noScrollbars = document.createElement('style');
noScrollbars.textContent = '* { scrollbar-width: none; }';
document.head.append(noScrollbars);
