import { defineConfig } from 'vitest/config';
import { projects as webProjects } from './apps/web/vitest.config';

export default defineConfig({
  test: {
    projects: ['packages/core/vitest.config.ts', 'packages/mount/vitest.config.ts', ...webProjects],
  },
});
