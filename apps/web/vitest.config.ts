import { playwright } from '@vitest/browser-playwright';
import { defineConfig, defineProject, mergeConfig } from 'vitest/config';
import vite from './vite.config';

export const projects = [
  defineProject({
    root: import.meta.dirname,
    test: { name: 'web-node', environment: 'node', include: ['src/**/*.test.ts'] },
  }),
  defineProject(
    mergeConfig(vite, {
      // React Aria's Virtualizer renders every row when NODE_ENV is "test" unless VIRT_ON is
      // set, and reads `process`, which the browser lacks. The Data grid's tests need the
      // virtualized grid the app ships.
      define: { 'process.env.VIRT_ON': JSON.stringify('1') },
      // vitest-browser-react loads react-dom/client after the first scan. On a cold optimizer
      // cache (CI, or any config change) Vite then re-optimizes and reloads the test page
      // mid-run, and the reloaded files fail with "Vitest failed to find the current suite".
      optimizeDeps: { include: ['react-dom/client'] },
      test: {
        name: 'web-browser',
        include: ['src/**/*.browser.test.tsx'],
        browser: {
          enabled: true,
          provider: playwright(),
          instances: [{ browser: 'chromium' }],
          headless: true,
        },
      },
    }),
  ),
];

export default defineConfig({ test: { projects } });
