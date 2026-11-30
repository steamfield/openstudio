import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'embed',
    include: ['src/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      provider: playwright(),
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
