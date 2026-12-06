import { defineConfig } from '@playwright/test';
import siteConfig from './playwright.config';

// Separate from the gate: the default *.spec.ts match never discovers the capture script.
export default defineConfig(siteConfig, {
  testDir: './e2e/support',
  testMatch: 'landing-baseline.ts',
  testIgnore: [],
  timeout: 600_000,
  retries: 0,
  reporter: 'list',
});
