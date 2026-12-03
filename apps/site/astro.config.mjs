import { satteri, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';
import { site } from './src/config.ts';
import { cspFirstIntegration } from './src/integrations/csp-first.ts';
import { pagefindIntegration } from './src/integrations/pagefind.ts';
import { shikiThemes } from './src/lib/code-themes.ts';
import { docsHastPlugins, docsShikiTransformers } from './src/lib/markdown.ts';
import { inlineScriptHashes, inlineStyleHashes } from './src/scripts/inline/hashes.ts';

// PUBLIC_ variables come from the environment first, then from .env files, the
// same precedence Vite gives import.meta.env, so the guard and the CSP below see
// what the bundle sees.
const env = {
  ...loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), 'PUBLIC_'),
  ...process.env,
};

// A production build without the PostHog key would ship with analytics silently
// off. Workers Builds sets WORKERS_CI_BRANCH; only `main` deploys production.
const productionBranch =
  process.env.WORKERS_CI_BRANCH === 'main' || process.env.CF_PAGES_BRANCH === 'main';
if (productionBranch && !env.PUBLIC_POSTHOG_KEY) {
  throw new Error(
    'PUBLIC_POSTHOG_KEY is not set for a production build. Add it as a Workers Builds build variable (plans/deliver-landing-site.md, Error model).',
  );
}

/** Where analytics events go, and only when a key turns analytics on. */
const analyticsHost = env.PUBLIC_POSTHOG_KEY
  ? env.PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com'
  : undefined;
/**
 * The hosts outside the site the CSP lets analytics reach. On PostHog's US or EU cloud,
 * posthog-js fetches the project's remote config from the region's assets host
 * (https://us-assets.i.posthog.com/array/<key>/config); a self-hosted or proxied host
 * serves both itself.
 */
const cloudRegion = analyticsHost?.match(/^https:\/\/(us|eu)\.i\.posthog\.com$/)?.[1];
const analyticsHosts = analyticsHost
  ? [analyticsHost, ...(cloudRegion ? [`https://${cloudRegion}-assets.i.posthog.com`] : [])]
  : [];

export default defineConfig({
  site: site.url,
  output: 'static',
  // Directory output with trailing slashes: /docs/install/ is served from
  // docs/install/index.html, so canonicals, links and the sitemap agree as-is.
  trailingSlash: 'always',
  build: { format: 'directory' },
  // Per-checkout caches: worktrees share node_modules through a symlink, and
  // the default cache directories live inside it.
  cacheDir: './.astro-cache',
  // The site shares its origin with the editor, whose browser-held keys depend on
  // every script on the origin being our own (plans/deliver-landing-site.md,
  // Decision 1). Astro writes a CSP meta tag on every page with a hash for each
  // inline script and style it emits, so nothing else inline runs. Pagefind's search
  // runs WebAssembly, which needs 'wasm-unsafe-eval'.
  security: {
    csp: {
      scriptDirective: {
        resources: ["'self'", "'wasm-unsafe-eval'"],
        // The theme script and the reveal gate, which Astro does not hash itself.
        hashes: inlineScriptHashes,
      },
      styleDirective: {
        // Shiki colors code with style attributes. Attributes can't run script, and
        // every <style> element still needs its hash.
        resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }],
        // The cascade layer order, which Astro does not hash itself.
        hashes: inlineStyleHashes,
      },
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        ["connect-src 'self'", ...analyticsHosts, 'https://api.github.com'].join(' '),
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
  integrations: [
    react(),
    mdx(),
    // Pages only: the error page and endpoints (.md, .txt, .png, .xml) stay out,
    // and so do blog tag pages, which are `noindex, follow`.
    sitemap({
      filter: (page) =>
        page.endsWith('/') && !page.includes('/404') && !page.includes('/blog/tags/'),
    }),
    // Astro writes the CSP meta tag at the end of <head>; this moves it before the head's
    // inline scripts, which a meta policy only covers when it comes first.
    cspFirstIntegration(),
    // Last, so it indexes the finished output.
    pagefindIntegration(),
  ],
  markdown: {
    // Sätteri is Astro's default processor; heading ids come first so the
    // anchor plugin can read them.
    processor: satteri({ hastPlugins: [satteriHeadingIdsPlugin(), ...docsHastPlugins] }),
    shikiConfig: {
      themes: shikiThemes,
      // Both themes as CSS variables; global.css picks one per theme.
      defaultColor: false,
      transformers: docsShikiTransformers,
    },
  },
  vite: {
    cacheDir: './.vite-cache',
    plugins: [tailwind()],
  },
});
