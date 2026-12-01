import { playwright } from '@vitest/browser-playwright';
import { defineConfig, defineProject, mergeConfig } from 'vitest/config';
import { localServerCommands, localServerProxy } from './src/test/local-server-commands';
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
      server: { proxy: { '/_studio': localServerProxy } },
      define: { 'process.env.VIRT_ON': JSON.stringify('1') },
      // vitest-browser-react loads react-dom/client after the first scan. On a cold optimizer
      // cache (CI, or any config change) Vite then re-optimizes and reloads the test page
      // mid-run, and the reloaded files fail with "Vitest failed to find the current suite".
      optimizeDeps: { include: ['react-dom/client'] },
      test: {
        name: 'web-browser',
        // Flag browser tests above 500 ms for review without failing them.
        slowTestThreshold: 500,
        include: ['src/**/*.browser.test.tsx'],
        // expect.poll and expect.element give up after 1 s by default. CI's single Linux job
        // runs the whole suite on a small runner, where an autosave or a render behind a wait
        // passes that while the sharded rr hosts never do. 5 s stays well inside the 15 s test
        // timeout; only a failing wait is slower.
        expect: { poll: { timeout: 5_000 } },
        browser: {
          enabled: true,
          commands: localServerCommands,
          provider: playwright(),
          instances: [{ browser: 'chromium' }],
          headless: true,
        },
      },
    }),
  ),
];

export default defineConfig({ test: { projects } });
