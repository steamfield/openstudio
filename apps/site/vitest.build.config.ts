import { defineConfig } from 'vitest/config';

// The acceptance tests (tests/*.test.ts) read dist/ after `astro build`; `bun run build` runs them.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/*.test.ts'],
    testTimeout: 180_000,
  },
});
