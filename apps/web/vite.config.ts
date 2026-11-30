import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { embedAssets } from './embed-assets';

// Resolve OpenChart through its published exports. No repository source aliases.
// A per-checkout cache: worktrees share node_modules through a symlink, and one shared
// node_modules/.vite let parallel browser test runs overwrite each other's optimized deps.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  cacheDir: '.vite',
  plugins: [tailwindcss(), embedAssets()],
});
