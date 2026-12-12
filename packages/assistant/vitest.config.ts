import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'assistant',
    environment: 'node',
    passWithNoTests: true,
    setupFiles: ['../test-network/src/node-setup.ts'],
    include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'eval/**/*.test.ts'],
  },
});
