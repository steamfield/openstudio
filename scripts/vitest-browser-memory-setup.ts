/** Collects discarded files and native caches before a new browser file's tests start. */
import { beforeAll } from 'vitest';
import { commands } from 'vitest/browser';

declare module 'vitest/browser' {
  interface BrowserCommands {
    collectBrowserMemory(): Promise<void>;
  }
}

beforeAll(() => commands.collectBrowserMemory());
