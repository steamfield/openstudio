/** Configures Node and Chromium editor tests with the real server commands and proxy. */
import { playwright } from '@vitest/browser-playwright';
import type { Plugin, UserConfig } from 'vite';
import { defineConfig, defineProject, mergeConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';
import { browserCacheDir, browserMemoryCommands } from '../../scripts/vitest-browser-memory';
import { localServerCommands, localServerProxy } from './src/test/local-server-commands';
import vite from './vite.config';

/** Set to `1` to run the browser tests on development React, as one CI shard does. */
const REACT_DEV_VARIABLE = 'VITEST_REACT_DEV';

const PRODUCTION_NODE_ENV = { 'process.env.NODE_ENV': JSON.stringify('production') };

/**
 * Compiles React's production build for the browser tests unless `VITEST_REACT_DEV` is `1`.
 * Production React cuts the run by about a quarter. It has no `act()`, so `renderStudio`
 * waits for the app to mount itself. Development React (warnings for keys, unknown props and
 * hook order) stays on one CI shard through the variable.
 */
function reactBuild(environment: NodeJS.ProcessEnv): UserConfig {
  // Each mode prebundles React differently, so each keeps its own optimizer cache; one shared
  // cache would be rebuilt on every switch, and two runs in different modes would overwrite it.
  if (environment[REACT_DEV_VARIABLE] === '1')
    return { cacheDir: browserCacheDir('.vite/react-development') };
  return {
    cacheDir: browserCacheDir('.vite/react-production'),
    // Source modules and prebundled dependencies each read NODE_ENV through their own define,
    // and Vite picks the JSX dev runtime from its mode, which Vitest keeps at "test".
    define: PRODUCTION_NODE_ENV,
    optimizeDeps: { rolldownOptions: { transform: { define: PRODUCTION_NODE_ENV } } },
    oxc: { jsx: { development: false } },
  };
}

/**
 * Keeps idle connections to the test server open. Test sign-in posts through Playwright's pooled
 * connections from this same process. Node closes an idle one after about 5 s, so a stall on a
 * busy host let the close land on a sign-in already being sent, which failed with "read
 * ECONNRESET".
 */
const keepIdleConnections: Plugin = {
  name: 'keep-idle-connections',
  configureServer(server) {
    if (server.httpServer && 'keepAliveTimeout' in server.httpServer)
      server.httpServer.keepAliveTimeout = 0;
  },
};

/** Editor test projects with isolated per-request server routing in Chromium. */
export const projects = [
  defineProject({
    root: import.meta.dirname,
    test: {
      name: 'web-node',
      environment: 'node',
      include: ['src/**/*.test.ts'],
      setupFiles: ['src/test/network/node-setup.ts'],
    },
  }),
  defineProject(
    mergeConfig(mergeConfig(vite, reactBuild(process.env)), {
      plugins: [keepIdleConnections],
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
      // vitest-browser-react and the tests load react-dom, and the setup file MSW, after the first
      // scan. On a cold optimizer cache (CI, or any config change) Vite then re-optimizes and
      // reloads the test page mid-run, and the reloaded files fail with "Vitest failed to find
      // the current suite".
      optimizeDeps: {
        include: [
          'react-dom',
          'react-dom/client',
          'mdast-util-gfm-table',
          'micromark-extension-gfm-table',
          'msw',
          'msw/experimental',
          '@mswjs/interceptors/fetch',
          '@mswjs/interceptors/XMLHttpRequest',
        ],
      },
      test: {
        name: 'web-browser',
        include: ['src/**/*.browser.test.tsx'],
        setupFiles: ['../../scripts/vitest-browser-memory-setup.ts', 'src/test/browser-setup.ts'],
        // expect.poll and expect.element give up after 1 s by default. CI runs the suite in
        // shards on small Linux runners, where an autosave or a render behind a wait
        // passes that while the rr hosts never do. A failing wait still fails at 5 s.
        expect: { poll: { timeout: 5_000 } },
        // A whole test on CI's runners takes about three times what it does on the rr hosts:
        // the assistant's reply-limit tests make 41 edits, 8 to 9 s on rr and 10 to 13 s on
        // CI, and a busy runner pushed them past the 15 s default (2026-12-05). 30 s is room
        // for that work, not for a wait.
        testTimeout: 30_000,
        browser: {
          enabled: true,
          commands: {
            ...browserMemoryCommands,
            ...localServerCommands,
            // Chromium's media setting is otherwise fixed for the run; this reaches matchMedia
            // and CSS @media rules alike. `apps/web/src/test/reduced-motion.ts` wraps it.
            emulateReducedMotion: (async (
              { page },
              reducedMotion: 'reduce' | 'no-preference' | null,
            ) => {
              await page.emulateMedia({ reducedMotion });
            }) satisfies BrowserCommand<['reduce' | 'no-preference' | null]>,
          },
          // Concurrent Linux shards share a memory limit that Chromium cannot see. Collect
          // renderer heaps before that limit stalls every page, while retaining ample room
          // for the 1,200-row editor regressions.
          provider: playwright({
            // Without a provider deadline, locator actions get the rest of the 30 s test.
            actionTimeout: 5_000,
            launchOptions: { args: ['--js-flags=--max-old-space-size=512'] },
          }),
          instances: [{ browser: 'chromium' }],
          headless: true,
        },
      },
    }),
  ),
];

/** Registers both editor test projects. */
export default defineConfig({ test: { projects } });
