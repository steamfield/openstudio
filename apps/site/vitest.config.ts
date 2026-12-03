/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

export default getViteConfig({
  test: {
    name: 'site',
    // getViteConfig roots Vite at the working directory; the root Vitest run starts from the repo root.
    root: import.meta.dirname,
    environment: 'happy-dom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    env: { PUBLIC_POSTHOG_KEY: '' },
    coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx}'] },
  },
});
