/** Configures the editor build, its script policy and development assets. */
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { embedAssets } from './embed-assets';

// Resolve OpenChart through its published exports. No repository source aliases.
// A per-checkout cache: worktrees share node_modules through a symlink, and one shared
// node_modules/.vite let parallel browser test runs overwrite each other's optimized deps.
/** Builds with a host-specific script source while leaving Vite HMR unrestricted. */
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  cacheDir: '.vite',
  plugins: [
    tailwindcss(),
    embedAssets(),
    {
      name: 'openstudio-content-security-policy',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: () => [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: `script-src ${process.env.STUDIO_CSP_SCRIPT_SRC || "'self'"}; object-src 'none'; base-uri 'self'; form-action 'none'`,
            },
            injectTo: 'head-prepend',
          },
        ],
      },
    },
  ],
});
