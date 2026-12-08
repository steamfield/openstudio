/** Configures Node and Chromium editor tests with the real server commands and proxy. */
import { playwright } from '@vitest/browser-playwright';
import { defineConfig, defineProject, mergeConfig } from 'vitest/config';
import { localServerCommands, localServerProxy } from './src/test/local-server-commands';
import vite from './vite.config';

/** Editor test projects with isolated per-request server routing in Chromium. */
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
      server: {
        proxy: {
          '/_studio': localServerProxy,
          '/sign-in': localServerProxy,
          '/sign-out': localServerProxy,
        },
      },
      define: { 'process.env.VIRT_ON': JSON.stringify('1') },
      // vitest-browser-react loads react-dom/client after the first scan. On a cold optimizer
      // cache (CI, or any config change) Vite then re-optimizes and reloads the test page
      // mid-run, and the reloaded files fail with "Vitest failed to find the current suite".
      optimizeDeps: { include: ['react-dom/client'] },
      test: {
        name: 'web-browser',
        include: ['src/**/*.browser.test.tsx'],
        setupFiles: ['src/test/browser-setup.ts'],
        // expect.poll and expect.element give up after 1 s by default. CI runs the suite in
        // six shards on small Linux runners, where an autosave or a render behind a wait
        // passes that while the rr hosts never do. A failing wait still fails at 5 s.
        expect: { poll: { timeout: 5_000 } },
        // A whole test on CI's runners takes about three times what it does on the rr hosts:
        // the assistant's reply-limit tests make 41 edits, 8 to 9 s on rr and 10 to 13 s on
        // CI, and a busy runner pushed them past the 15 s default (2026-12-05). 30 s is room
        // for that work, not for a wait.
        testTimeout: 30_000,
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

/** Registers both editor test projects. */
export default defineConfig({ test: { projects } });
