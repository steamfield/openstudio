/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import { getViteConfig } from 'astro/config';
import { defineProject } from 'vitest/config';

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
  defineProject({
    root: import.meta.dirname,
    // Pre-bundled up front, so Vite doesn't find them mid-run, re-optimize and reload the page under a test.
    optimizeDeps: {
      include: [
        'react',
        'react/jsx-dev-runtime',
        'react-dom/client',
        'vitest-browser-react',
        '@steamfield/ui/react/agent-demo',
      ],
    },
    // Tailwind as the site build runs it, so the islands' @apply styles lay them out in tests too.
    plugins: [tailwindcss()],
    test: {
      name: 'site-browser',
      include: ['src/**/*.browser.test.tsx'],
      setupFiles: ['./src/test/browser-setup.ts'],
      // The same 5 s condition waits the editor's browser tests use on CI's small runners.
      expect: { poll: { timeout: 5_000 } },
      browser: {
        enabled: true,
        provider: playwright(),
        instances: [{ browser: 'chromium' }],
        headless: true,
      },
    },
  }),
];

export default { test: { projects } };
