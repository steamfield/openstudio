import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'reader',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
