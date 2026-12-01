import { defineConfig } from 'vitest/config';
import { projects as webProjects } from './apps/web/vitest.config';

export default defineConfig({
  test: {
    projects: [
      'packages/core/vitest.config.ts',
      'packages/assistant/vitest.config.ts',
      'packages/library/vitest.config.ts',
      'packages/mount/vitest.config.ts',
      'packages/embed/vitest.config.ts',
      ...webProjects,
    ],
  },
});
