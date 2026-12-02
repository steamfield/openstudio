/** Configures the editor build, its script policy and development assets. */
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { embedAssets } from './embed-assets';

/**
 * Builds with a host-specific script source while leaving Vite HMR unrestricted.
 * @throws {Error} When STUDIO_CSP_SCRIPT_SRC is not a single supported script source.
 */
function contentSecurityPolicy(): Plugin {
  const source = process.env.STUDIO_CSP_SCRIPT_SRC ?? "'self'";
  const isURL =
    URL.canParse(source) &&
    ['http:', 'https:'].includes(new URL(source).protocol) &&
    source.endsWith('/') &&
    !/[\s;]/.test(source);
  if (source !== "'self'" && !isURL) {
    throw new Error(
      `STUDIO_CSP_SCRIPT_SRC must be 'self' or an absolute URL ending in "/" (got "${source}")`,
    );
  }
  return {
    name: 'openstudio-content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            // fflate's async zip (embed download) runs in a worker built from a blob: URL.
            content: `script-src ${source}; worker-src ${source} blob:; object-src 'none'; base-uri 'self'; form-action 'none'`,
          },
          injectTo: 'head-prepend',
        },
      ],
    },
  };
}

const root = import.meta.dirname;

/**
 * Configures the editor and callback entries with relative assets and development plugins.
 * @throws {Error} When STUDIO_CSP_SCRIPT_SRC is invalid.
 */
export default defineConfig({
  // Resolve OpenChart through its published exports. No repository source aliases.
  root,
  base: './',
  // A per-checkout cache: worktrees share node_modules through a symlink, and one shared
  // node_modules/.vite let parallel browser test runs overwrite each other's optimized deps.
  cacheDir: '.vite',
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        openrouterCallback: resolve(root, 'openrouter-callback.html'),
        opendataCallback: resolve(root, 'opendata-callback.html'),
      },
    },
  },
  plugins: [tailwindcss(), embedAssets(), contentSecurityPolicy()],
});
