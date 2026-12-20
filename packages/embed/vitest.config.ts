import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { browserCacheDir } from '../../scripts/vitest-browser-memory';

export default defineConfig({
  cacheDir: browserCacheDir(),
  root: import.meta.dirname,
  test: {
    name: 'embed',
    // expect.poll and expect.element give up after 1 s by default, which a map's first draw
    // (loading its renderer) passes on a loaded host. Same 5 s wait as apps/web and apps/site.
    expect: { poll: { timeout: 5_000 } },
    include: ['src/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      provider: playwright({ actionTimeout: 5_000 }),
      instances: [{ browser: 'chromium' }],
      headless: true,
      commands: {
        async setEmbedColorScheme({ page }, colorScheme: 'light' | 'dark') {
          await page.emulateMedia({ colorScheme });
        },
      },
    },
  },
});
