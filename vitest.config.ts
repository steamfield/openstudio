import { defineConfig } from 'vitest/config';
import { projects as siteProjects } from './apps/site/vitest.config';
import { projects as webProjects } from './apps/web/vitest.config';
import { DurationSequencer } from './scripts/vitest-sequencer';

export default defineConfig({
  test: {
    // Reporters read this from the root config only; a project-level value is ignored. Browser
    // tests run at p50 ~0.8 s and p90 ~1.6 s, so 2 s marks the outliers worth a look.
    slowTestThreshold: 2_000,
    // Vitest reads the sequencer from the root config only. It balances `--shard` by the
    // recorded durations in scripts/vitest-durations.json; unsharded runs are unchanged.
    sequence: { sequencer: DurationSequencer },
    projects: [
      'packages/core/vitest.config.ts',
      'packages/assistant/vitest.config.ts',
      'packages/library/vitest.config.ts',
      'packages/geography/vitest.config.ts',
      'packages/mount/vitest.config.ts',
      'packages/embed/vitest.config.ts',
      'packages/reader/vitest.config.ts',
      ...siteProjects,
      ...webProjects,
    ],
  },
});
