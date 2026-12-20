/** The deploy folder assembly: run with `bun test scripts/assemble-deploy.test.ts`. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { AssembleDeployError, assembleDeploy } from './assemble-deploy';

let root: string;
let siteDist: string;
let webDist: string;

/** Writes each `path: contents` pair beneath `dir`, creating folders as needed. */
function writeTree(dir: string, files: Record<string, string>): void {
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), contents);
  }
}

/** Every file beneath `dir` with its contents, keyed by its path relative to `dir`. */
function readTree(dir: string): Record<string, string> {
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
  return Object.fromEntries(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const path = join(entry.parentPath, entry.name);
        return [path.slice(dir.length + 1), readFileSync(path, 'utf8')];
      })
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

/**
 * The headers a Workers `_headers` file gives `path`, by Cloudflare's rules: every matching
 * rule applies in file order, a header set twice is joined with ", ", and `! Name` removes
 * one set by a rule above. Names are lowercased, as a response reports them.
 */
function headersFor(file: string, path: string): Record<string, string> {
  const headers: Record<string, string> = {};
  let matches = false;
  for (const line of file.split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      matches = line.endsWith('*') ? path.startsWith(line.slice(0, -1)) : path === line;
      continue;
    }
    if (!matches) continue;
    const rule = line.trim();
    if (rule.startsWith('! ')) {
      delete headers[rule.slice(2).toLowerCase()];
      continue;
    }
    const colon = rule.indexOf(':');
    const name = rule.slice(0, colon).trim().toLowerCase();
    const value = rule.slice(colon + 1).trim();
    headers[name] = headers[name] ? `${headers[name]}, ${value}` : value;
  }
  return headers;
}

/** A site build as astro writes it, with the root-only Workers files from public/. */
const SITE_BUILD = {
  'index.html': '<h1>OpenStudio</h1>',
  '404.html': '<h1>Page not found</h1>',
  'docs/index.html': '<h1>Docs</h1>',
  _headers: '/*\n  X-Frame-Options: DENY\n',
  _redirects: '/rss.xml /blog/rss.xml 301\n',
};

/** An editor build as vite writes it, with its public/_headers copied to the root. */
const EDITOR_BUILD = {
  'index.html': '<div id="root"></div>',
  'opendata-callback.html': '<p role="status"></p>',
  'assets/index-abc123.js': 'console.log("editor")',
  'embed/openstudio-embed.js': 'console.log("embed")',
  _headers: '/*\n  X-Frame-Options: SAMEORIGIN\n',
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'assemble-deploy-'));
  siteDist = join(root, 'site-dist');
  webDist = join(root, 'web-dist');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('assembleDeploy', () => {
  test('copies the editor into the site build as app/, without its root-only _headers', () => {
    writeTree(siteDist, SITE_BUILD);
    writeTree(webDist, EDITOR_BUILD);

    assembleDeploy({ siteDist, webDist });

    expect(readTree(siteDist)).toEqual({
      '404.html': SITE_BUILD['404.html'],
      _headers: SITE_BUILD._headers,
      _redirects: SITE_BUILD._redirects,
      'app/assets/index-abc123.js': EDITOR_BUILD['assets/index-abc123.js'],
      'app/embed/openstudio-embed.js': EDITOR_BUILD['embed/openstudio-embed.js'],
      'app/index.html': EDITOR_BUILD['index.html'],
      'app/opendata-callback.html': EDITOR_BUILD['opendata-callback.html'],
      'docs/index.html': SITE_BUILD['docs/index.html'],
      'index.html': SITE_BUILD['index.html'],
    });
    expect(readTree(webDist)).toEqual(EDITOR_BUILD);
  });

  test('leaves out an editor _redirects too, and keeps a nested file of that name', () => {
    writeTree(siteDist, SITE_BUILD);
    writeTree(webDist, {
      'index.html': EDITOR_BUILD['index.html'],
      _redirects: '/old /new 301\n',
      'assets/_redirects': 'an asset that happens to share the name',
    });

    assembleDeploy({ siteDist, webDist });

    expect(readTree(siteDist)).toEqual({
      '404.html': SITE_BUILD['404.html'],
      _headers: SITE_BUILD._headers,
      _redirects: SITE_BUILD._redirects,
      'app/assets/_redirects': 'an asset that happens to share the name',
      'app/index.html': EDITOR_BUILD['index.html'],
      'docs/index.html': SITE_BUILD['docs/index.html'],
      'index.html': SITE_BUILD['index.html'],
    });
  });

  test('gives the editor under /app/ the headers its own _headers gives it, plus noindex', () => {
    const repo = join(import.meta.dirname, '..');
    const site = readFileSync(join(repo, 'apps/site/public/_headers'), 'utf8');
    const editor = readFileSync(join(repo, 'apps/web/public/_headers'), 'utf8');

    for (const path of ['/', '/assets/index-abc123.js', '/opendata-callback.html']) {
      expect(headersFor(site, `/app${path}`)).toEqual({
        ...headersFor(editor, path),
        'x-robots-tag': 'noindex',
      });
    }
  });

  test('refuses when the site build is missing', () => {
    writeTree(webDist, EDITOR_BUILD);

    expect(() => assembleDeploy({ siteDist, webDist })).toThrow(
      new AssembleDeployError(
        `The site build is missing: ${siteDist}/index.html does not exist. Run bun run build:deploy, which builds it first.`,
      ),
    );
  });

  test('refuses an editor build that never finished, leaving the site build untouched', () => {
    writeTree(siteDist, SITE_BUILD);
    writeTree(webDist, { 'assets/index-abc123.js': EDITOR_BUILD['assets/index-abc123.js'] });

    expect(() => assembleDeploy({ siteDist, webDist })).toThrow(
      new AssembleDeployError(
        `The editor build is missing: ${webDist}/index.html does not exist. Run bun run build:deploy, which builds it first.`,
      ),
    );
    expect(readTree(siteDist)).toEqual(SITE_BUILD);
  });

  test('refuses to copy over an app/ the site build already has', () => {
    const siteWithApp = { ...SITE_BUILD, 'app/index.html': '<h1>A site page at /app/</h1>' };
    writeTree(siteDist, siteWithApp);
    writeTree(webDist, EDITOR_BUILD);

    expect(() => assembleDeploy({ siteDist, webDist })).toThrow(
      new AssembleDeployError(
        `${siteDist}/app already exists, so the editor would be copied over it. The site must not publish anything at /app/; rebuild the site to clear an earlier assembly.`,
      ),
    );
    expect(readTree(siteDist)).toEqual(siteWithApp);
  });
});

test('only an opt-in demo build marks the static editor for account discovery', () => {
  writeTree(siteDist, SITE_BUILD);
  const original = '<html><head><title>OpenStudio</title></head><body></body></html>';
  writeTree(webDist, { ...EDITOR_BUILD, 'index.html': original });
  assembleDeploy({ siteDist, webDist, demo: true });
  expect(readTree(siteDist)['app/index.html']).toBe(
    '<html><head><title>OpenStudio</title><meta name="openstudio-demo" content="/app/"></head><body></body></html>',
  );
  expect(readTree(webDist)['index.html']).toBe(original);
  expect(readTree(siteDist)['index.html']).toBe(SITE_BUILD['index.html']);
});

test('an opted-in editor needs a head for the demo setting', () => {
  writeTree(siteDist, SITE_BUILD);
  writeTree(webDist, EDITOR_BUILD);
  expect(() => assembleDeploy({ siteDist, webDist, demo: true })).toThrow(AssembleDeployError);
  expect(readTree(siteDist)).toEqual(SITE_BUILD);
});
