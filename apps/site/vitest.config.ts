/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import { getViteConfig } from 'astro/config';
import { defineProject } from 'vitest/config';
import { browserCacheDir, browserMemoryCommands } from '../../scripts/vitest-browser-memory';

/**
 * Browser tests that hold or fail a module request through the page's DevTools session. Files
 * running in parallel share that session: one file's `Fetch.enable` replaces another's patterns and
 * its cleanup's `Fetch.disable` ends every hold, so these run one file at a time in their own project.
 * `src/test/network-hold-tests.test.ts` checks the list against the files that call the hold helpers.
 */
export const NETWORK_HOLD_TESTS = [
  'src/components/landing/publish/publish-motion-failure.browser.test.tsx',
  'src/components/landing/refine/refine-motion-failure.browser.test.tsx',
  'src/components/landing/tables/tables-cold.browser.test.tsx',
  'src/components/landing/tables/tables-load-failure.browser.test.tsx',
  'src/components/landing/tables/tables-replay.browser.test.tsx',
  'src/demo/test/walkthrough-late-motion.browser.test.tsx',
];

/** A Chromium project for the landing islands and walkthroughs. */
function browserProject(
  name: string,
  files: { include: string[]; exclude?: string[] },
  serial = false,
) {
  return defineProject({
    root: import.meta.dirname,
    cacheDir: browserCacheDir(),
    // Pre-bundled up front, so Vite doesn't find them mid-run, re-optimize and reload the page under a test.
    optimizeDeps: {
      include: [
        'react',
        'react/jsx-dev-runtime',
        'react-dom/client',
        'vitest-browser-react',
        '@steamfield/ui/react/agent-demo',
        'msw',
        'msw/experimental',
        '@mswjs/interceptors/fetch',
        '@mswjs/interceptors/XMLHttpRequest',
      ],
    },
    // Tailwind as the site build runs it, so the islands' @apply styles lay them out in tests too.
    plugins: [tailwindcss()],
    test: {
      name,
      ...files,
      fileParallelism: !serial,
      setupFiles: [
        '../../scripts/vitest-browser-memory-setup.ts',
        './src/test/browser-setup.ts',
        ...(serial ? [] : ['./src/test/network-setup.ts']),
      ],
      // The same 5 s condition waits the editor's browser tests use on CI's small runners.
      expect: { poll: { timeout: 5_000 } },
      browser: {
        commands: browserMemoryCommands,
        enabled: true,
        // Match the editor's renderer budget when shards share the Linux host.
        provider: playwright({
          actionTimeout: 5_000,
          launchOptions: { args: ['--js-flags=--max-old-space-size=512'] },
        }),
        instances: [{ browser: 'chromium' }],
        headless: true,
      },
    },
  });
}

export const projects = [
  getViteConfig({
    test: {
      name: 'site',
      // getViteConfig roots Vite at the working directory; the root Vitest run starts from the repo root.
      root: import.meta.dirname,
      environment: 'happy-dom',
      globals: true,
      include: ['src/**/*.test.{ts,tsx}'],
      exclude: ['src/**/*.browser.test.tsx'],
      setupFiles: ['./tests/setup.ts'],
      env: { PUBLIC_POSTHOG_KEY: '' },
      // The same 5 s condition waits as site-browser: a first GSAP import on a loaded runner takes over 1 s.
      expect: { poll: { timeout: 5_000 } },
      coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx}'] },
    },
  }),
  // Landing islands mount real charts and drive real controls, which happy-dom can't
  // lay out, so their tests run in Chromium (.claude/rules/testing.md).
  browserProject('site-browser', {
    include: ['src/**/*.browser.test.tsx'],
    exclude: NETWORK_HOLD_TESTS,
  }),
  browserProject('site-browser-network', { include: NETWORK_HOLD_TESTS }, true),
];

export default { test: { projects } };
