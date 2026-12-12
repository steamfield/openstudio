// The built site's release claims, blog feed, content security policy and analytics in the build.
// Acceptance tests over the real build in dist/ (`bun run build` runs them after `astro build`); shared readers and probe builds are in build.test-support.ts.

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { revealGateHash, revealGateScript } from '@steamfield/ui/reveal';
import { loadEnv } from 'vite';
import { describe, expect, it } from 'vitest';
import { docsAreas } from '../../src/config';
import {
  absolute,
  astroBuild,
  htmlFiles,
  installBuildWindow,
  page,
  publishedSlugs,
  read,
  window,
  withSiteCopy,
} from './build.test-support';

installBuildWindow();

/** The page's CSP meta tag content. */
const policyIn = (root: string, file: string) =>
  page(root, file)
    .querySelector('meta[http-equiv="content-security-policy"]')
    ?.getAttribute('content') ?? '';

/** One directive of a policy, such as `connect-src 'self' https://api.github.com`. */
const directive = (policy: string, name: string) =>
  policy
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `)) ?? '';

describe('Run OpenStudio release claims', () => {
  it('names no unpublished distribution', () => {
    const sections = docsAreas.find((area) => area.id === 'run')?.sections.map(({ id }) => id);
    if (!sections?.length) throw new Error('Run OpenStudio has no sections');
    const files = htmlFiles('dist').filter((file) =>
      sections.some((section) => file.startsWith(`docs/${section}/`)),
    );
    const problems = files.flatMap((file) => {
      const doc = page('dist', file);
      // The image is published (plan 26); the npm package and the installer are not.
      return ['@opendata-ai/openstudio', 'install.sh']
        .filter((name) => doc.documentElement.outerHTML.includes(name))
        .map((name) => `${file}: ${name}`);
    });
    expect(files.length).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });
});

describe('the blog', () => {
  it("lists the published posts, and each RSS item has an absolute URL on the site's host", () => {
    const slugs = publishedSlugs();
    const listed = [...page('dist', 'blog/index.html').querySelectorAll('.blog-entry-title a')]
      .map((a) => a.getAttribute('href'))
      .sort();
    expect(listed).toEqual(slugs.map((slug) => `/blog/${slug}/`));
    const feed = new window.DOMParser().parseFromString(read('dist', 'blog/rss.xml'), 'text/xml');
    const links = [...feed.querySelectorAll('channel > item > link')]
      .map((link) => link.textContent)
      .sort();
    expect(links).toEqual(slugs.map((slug) => absolute(`/blog/${slug}/`)));
  });
});

describe('the content security policy', () => {
  const policyOf = (file: string) => policyIn('dist', file);
  const sha256 = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

  // A meta policy covers only what the browser parses after it (integrations/csp-first.ts).
  it('puts the policy first in the head, right after the charset, on every page', () => {
    const problems: string[] = [];
    for (const file of htmlFiles('dist')) {
      const [charset, policy] = page('dist', file).head.children;
      if (
        charset?.outerHTML !== '<meta charset="utf-8">' ||
        policy?.getAttribute('http-equiv') !== 'content-security-policy'
      )
        problems.push(`${file}: ${charset?.outerHTML} then ${policy?.outerHTML.slice(0, 60)}`);
    }
    expect(problems).toEqual([]);
  });

  it("allows only the site's own scripts and styles, by hash for each inline one, on every page", () => {
    const problems: string[] = [];
    for (const file of htmlFiles('dist')) {
      const policy = policyOf(file);
      const scriptSrc = directive(policy, 'script-src');
      const styleSrc = directive(policy, 'style-src');
      if (/unsafe-inline|https?:|\*/.test(scriptSrc)) problems.push(`${file}: ${scriptSrc}`);
      if (/unsafe-inline|https?:|\*/.test(styleSrc)) problems.push(`${file}: ${styleSrc}`);
      const doc = page('dist', file);
      for (const script of doc.querySelectorAll('script:not([src])')) {
        const type = script.getAttribute('type');
        if (type && type !== 'module' && type !== 'text/javascript') continue;
        if (!scriptSrc.includes(sha256(script.textContent ?? '')))
          problems.push(`${file}: inline script without its hash`);
      }
      for (const style of doc.querySelectorAll('style')) {
        if (!styleSrc.includes(sha256(style.textContent ?? '')))
          problems.push(
            `${file}: inline style without its hash: ${style.textContent?.slice(0, 60)}`,
          );
      }
    }
    expect(problems).toEqual([]);
  });

  it('carries the reveal gate in the head, allowed by the hash the package exports', () => {
    const home = page('dist', 'index.html');
    const gate = [...home.head.querySelectorAll('script:not([src])')].find(
      (script) => script.textContent === revealGateScript,
    );
    expect(gate).toBeDefined();
    expect(policyOf('index.html')).toContain(`'${revealGateHash}'`);
  });
});

describe('analytics in the build', () => {
  /** Every JavaScript file the landing page loads or may load, by path. */
  function scriptsOf(root: string): Map<string, string> {
    const reached = new Map<string, string>();
    const html = read(root, 'index.html');
    const pending = [...html.matchAll(/<script[^>]*\ssrc="\/([^"]+\.js)"/g)].map((m) => m[1] ?? '');
    for (const [index, m] of [
      ...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g),
    ].entries())
      reached.set(`inline-${index}`, m[1] ?? '');
    for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
      if (reached.has(path)) continue;
      const source = read(root, path);
      reached.set(path, source);
      for (const m of source.matchAll(
        /(?:\bfrom|\bimport)\s*\(?\s*["'`]\.{0,2}\/?([^"'`]+\.js)["'`]/g,
      )) {
        const target = m[1] ?? '';
        if (target.includes('${')) continue;
        const resolved = new URL(target, `https://dist.invalid/${path}`).pathname.slice(1);
        if (existsSync(join(root, resolved))) pending.push(resolved);
      }
    }
    return reached;
  }
  const containing = (reached: Map<string, string>, text: string) =>
    [...reached].filter(([, source]) => source.includes(text)).map(([path]) => path);

  it('loads no analytics or consent code, and allows no analytics host, without a key', () => {
    // Its own build: dist/ has a key wherever production analytics is on (Workers Builds, CI).
    withSiteCopy((root) => {
      const built = astroBuild(root, join(root, 'dist'), {
        OPENSTUDIO_REPO_ROOT: resolve('../..'),
      });
      expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0);
      const reached = scriptsOf(join(root, 'dist'));
      expect(reached.size).toBeGreaterThan(0);
      expect(containing(reached, 'us.i.posthog.com')).toEqual([]);
      expect(containing(reached, 'sf-consent')).toEqual([]);
      expect(directive(policyIn(join(root, 'dist'), 'index.html'), 'connect-src')).toBe(
        "connect-src 'self' https://api.github.com",
      );
    });
  });

  it('builds dist/ with or without analytics as its environment says', () => {
    const env = {
      ...loadEnv('production', process.cwd(), 'PUBLIC_'),
      ...process.env,
    };
    const reached = scriptsOf('dist');
    const connect = directive(policyIn('dist', 'index.html'), 'connect-src');
    if (!env.PUBLIC_POSTHOG_KEY) {
      expect(containing(reached, 'sf-consent')).toEqual([]);
      expect(connect).toBe("connect-src 'self' https://api.github.com");
      return;
    }
    expect(containing(reached, env.PUBLIC_POSTHOG_KEY)).not.toEqual([]);
    expect(containing(reached, 'sf-consent')).not.toEqual([]);
    // PostHog's own cloud also serves remote config from the region's assets host.
    const host = env.PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
    const region = host.match(/^https:\/\/(us|eu)\.i\.posthog\.com$/)?.[1];
    const hosts = region ? `${host} https://${region}-assets.i.posthog.com` : host;
    expect(connect).toBe(`connect-src 'self' ${hosts} https://api.github.com`);
  });
});
