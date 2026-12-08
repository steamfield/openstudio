import { defineConfig } from 'vitest/config';
import { projects as siteProjects } from './apps/site/vitest.config';
import { projects as webProjects } from './apps/web/vitest.config';

export default defineConfig({
  test: {
    // Reporters read this from the root config only; a project-level value is ignored. Browser
    // tests run at p50 ~0.8 s and p90 ~1.6 s, so 2 s marks the outliers worth a look.
    slowTestThreshold: 2_000,
    projects: [
      'packages/core/vitest.config.ts',
      'packages/assistant/vitest.config.ts',
      'packages/library/vitest.config.ts',
      'packages/geography/vitest.config.ts',
      'packages/mount/vitest.config.ts',
      'packages/embed/vitest.config.ts',
      ...siteProjects,
      ...webProjects,
    ],
  },
});
