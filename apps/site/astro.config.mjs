import { satteri, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { site } from './src/config.ts';
import { cspFirstIntegration } from './src/integrations/csp-first.ts';
import { pagefindIntegration } from './src/integrations/pagefind.ts';
import { analyticsConfig } from './src/lib/analytics-config.ts';
import { shikiThemes } from './src/lib/code-themes.ts';
import { docsHastPlugins, docsShikiTransformers } from './src/lib/markdown.ts';
import { inlineScriptHashes, inlineStyleHashes } from './src/scripts/inline/hashes.ts';

// Throws for a production build without a PostHog key, which would ship with analytics silently off.
const analytics = analyticsConfig(process.env.NODE_ENV ?? 'production', process.cwd(), process.env);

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
  // normally runs in its own worker. If that worker fails, its main-thread fallback
  // fetches the index from 'self' and compiles WebAssembly with 'wasm-unsafe-eval'.
  // The deployed routes tests exercise both paths under this policy.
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
        analytics.connectSrc,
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
