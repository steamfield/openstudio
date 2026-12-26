// Shared readers for the build acceptance tests: the dist/ page reader with one happy-dom window per test, the probe
// build runner, the CSP readers and the lists of published docs and blog pages.

import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach } from 'vitest';
import { site } from '../../src/config';

export const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

export const absolute = (path: string) => new URL(path, site.url).href;

// One window per test, closed after it: parsed documents stay referenced by their window,
// so a single shared one grows past the 2 GB heap Cloudflare's build image gives Node.
export let window = new Window();

export function page(root: string, path: string): Document {
  // happy-dom names every element with an id on the window that parsed it (window[id]),
  // even in a DOMParser document. A closed window stays reachable until V8 runs a
  // memory-reducing collection, so through those names each test's pages outlived it and
  // the worker's heap climbed toward the 2 GB limit across tests. Drop the names the parse added.
  const named = new Set(Object.keys(window));
  const doc = new window.DOMParser().parseFromString(read(root, path), 'text/html');
  for (const key of Object.keys(window)) if (!named.has(key)) Reflect.deleteProperty(window, key);
  return doc as unknown as Document;
}

/**
 * The site's own pages. `bun run build:deploy` copies the editor into dist/app/ after
 * these tests run; leaving it out keeps them about the site when run over that folder.
 */
export function htmlFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html') && !file.startsWith('app/'))
    .sort();
}

/**
 * Runs `astro build` into `out` with `env` added, from `cwd`. Analytics variables
 * from the calling shell are dropped, so only `env` and the probe's own files set them.
 */
export function astroBuild(cwd: string, out: string, env: Record<string, string>) {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('PUBLIC_POSTHOG_')),
  );
  return spawnSync('bunx', ['--no-install', 'astro', 'build', '--outDir', out], {
    cwd,
    encoding: 'utf8',
    timeout: 150_000,
    env: { ...inherited, WORKERS_CI_BRANCH: '', CF_PAGES_BRANCH: '', ...env },
  });
}

/**
 * Runs `probe` on a copy of the site's sources in a sibling of apps/site, so Node
 * finds the workspace's dependencies by walking up, then removes the copy.
 */
export function withSiteCopy(probe: (root: string) => void): void {
  const root = mkdtempSync(join(resolve('..'), '.site-probe-'));
  try {
    for (const entry of ['src', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json']) {
      cpSync(entry, join(root, entry), { recursive: true });
    }
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'dir');
    probe(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** Slugs of the posts a production build publishes: every file in src/content/blog not marked `draft: true`. */
export const publishedSlugs = () =>
  readdirSync('src/content/blog')
    .filter((file) => /\.mdx?$/.test(file))
    .filter(
      (file) =>
        !/^draft:\s*true\s*$/m.test(read('src/content/blog', file).split(/^---$/m)[1] ?? ''),
    )
    .map((file) => file.replace(/\.mdx?$/, ''))
    .sort();

export const DOC_PAGES = [
  'docs/make-the-chart/choose-a-chart-type/index.html',
  'docs/make-the-chart/highlight-and-color/index.html',
  'docs/make-the-chart/axes-labels-sorting/index.html',
  'docs/make-the-chart/notes-and-text/index.html',
  'docs/make-the-chart/tables/index.html',
  'docs/make-the-chart/maps/index.html',
  'docs/style/use-a-theme/index.html',
  'docs/style/make-your-house-theme/index.html',
  'docs/share/export-an-image/index.html',
  'docs/share/embed-on-your-site/index.html',
  'docs/share/open-from-a-link/index.html',
  'docs/assistant/ask-the-assistant/index.html',
  'docs/assistant/what-is-sent-where/index.html',
  'docs/get-started/what-openstudio-is/index.html',
  'docs/local-mode/overview/index.html',
  'docs/agents/connect-an-agent/index.html',
  'docs/get-started/make-your-first-chart/index.html',
  'docs/get-started/where-your-charts-are-saved/index.html',
  'docs/chart-types/list/index.html',
  'docs/operations/list/index.html',
  'docs/project-format/studio-json/index.html',
  'docs/self-hosting/set-up-for-a-team/index.html',
  'docs/self-hosting/docker/index.html',
  'docs/self-hosting/organization-sign-in/index.html',
  'docs/self-hosting/publish-to-your-cdn/index.html',
  'docs/self-hosting/kubernetes/index.html',
  'docs/self-hosting/aws/index.html',
  'docs/self-hosting/static-build/index.html',
  'docs/choose-how-to-run/compare/index.html',
  'docs/local-mode/security-model/index.html',
  'docs/self-hosting/back-up-and-upgrade/index.html',
  'docs/configuration/troubleshooting/index.html',
  'docs/configuration/reference/index.html',
  'docs/add-data/fix-cells-and-columns/index.html',
  'docs/add-data/prepare-your-data/index.html',
  'docs/add-data/paste-a-table/index.html',
  'docs/add-data/find-public-data/index.html',
  'docs/add-data/check-columns/index.html',
  'docs/add-data/shape-your-data/index.html',
  'docs/add-data/upload-a-file/index.html',
];

export function plain(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

export function installBuildWindow() {
  afterEach(async () => {
    await window.happyDOM.close();
    window = new Window();
  });
}
