import { join } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { browserCacheDir } from '../../scripts/vitest-browser-memory';

export default defineConfig({
  cacheDir: browserCacheDir(),
  root: import.meta.dirname,
  test: {
    name: 'mount',
    // expect.poll and expect.element give up after 1 s by default, which a map's first draw
    // (loading its renderer) passes on a loaded host. Same 5 s wait as apps/web and apps/site.
    expect: { poll: { timeout: 5_000 } },
    include: ['src/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      provider: playwright({
        actionTimeout: 5_000,
        // The fallback must wrap differently from the late-loading Source Serif title.
        // Some Linux hosts resolve monospace to WenQuanYi, which produces identical line breaks.
        launchOptions:
          process.platform === 'linux'
            ? {
                env: {
                  HOME: process.env.HOME,
                  PATH: process.env.PATH,
                  LANG: process.env.LANG,
                  DISPLAY: process.env.DISPLAY,
                  XAUTHORITY: process.env.XAUTHORITY,
                  FONTCONFIG_FILE: join(import.meta.dirname, 'test', 'fonts.conf'),
                },
              }
            : undefined,
      }),
      instances: [{ browser: 'chromium' }],
      headless: true,
    },
  },
});
