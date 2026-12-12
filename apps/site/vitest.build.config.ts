import { defineConfig } from 'vitest/config';

// The acceptance tests (tests/**/*.test.ts) read dist/ after `astro build`; `bun run build` runs them.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 180_000,
    // Cloudflare's build image gives Node a 2 GB heap; hold the workers to it so a test that
    // outgrows it fails here and in CI, not only in the deploy.
    execArgv: ['--max-old-space-size=2048'],
  },
});
