import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'core', environment: 'node', include: ['src/**/*.test.ts'] } },
      {
        extends: './vite.config.ts',
        // React Aria's Virtualizer renders every row when NODE_ENV is "test" unless VIRT_ON is
        // set, and reads `process`, which the browser lacks. The Data grid's tests need the
        // virtualized grid the app ships.
        define: { 'process.env.VIRT_ON': JSON.stringify('1') },
        test: {
          name: 'app',
          include: ['src/**/*.browser.test.tsx'],
          browser: {
            enabled: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
            headless: true,
          },
        },
      },
    ],
  },
});
