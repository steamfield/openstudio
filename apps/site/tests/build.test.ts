// Acceptance tests over the real build in dist/. `bun run build` runs them after
// `astro build`. Probe builds (a bad docs page, a production build without a key,
// a build with no key at all, a build whose analytics settings come from a .env
// file) run in their own folders.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { revealGateHash, revealGateScript } from '@steamfield/ui/reveal';
import { Window } from 'happy-dom';
import { loadEnv } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { DOCS_HOME, docsAreas, site } from '../src/config';
import { blogIslandProblems, hasFigures } from '../src/demo/blog-islands';
import { demoEntries, demoEntry } from '../src/demo/registry';
import {
  agentsPortability,
  findDataTurn,
  highlightTurn,
  rangeTurn,
  suggestTurn,
  titleTurn,
} from '../src/landing/agents';
import { type LinkedCopyPart, landingCopy } from '../src/landing/copy';
import { PUBLISH_SAMPLE } from '../src/landing/publish';
import { sampleProject } from '../src/lib/studio-demo';
import { measuredSvg, previewFrames } from '../src/lib/studio-export';

const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');
const absolute = (path: string) => new URL(path, site.url).href;
// One window per test, closed after it: parsed documents stay referenced by their window,
// so a single shared one grows past the 2 GB heap Cloudflare's build image gives Node.
let window = new Window();
afterEach(async () => {
  await window.happyDOM.close();
  window = new Window();
});

function page(root: string, path: string): Document {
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
function htmlFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html') && !file.startsWith('app/'))
    .sort();
}

/** The page's visible text: the body without scripts, styles or templates. */
function visibleText(doc: Document): string {
  const body = doc.body.cloneNode(true) as HTMLElement;
  for (const node of body.querySelectorAll('script, style, template, noscript')) node.remove();
  return (body.textContent ?? '').replace(/\s+/g, ' ');
}

/**
 * Runs `astro build` into `out` with `env` added, from `cwd`. Analytics variables
 * from the calling shell are dropped, so only `env` and the probe's own files set them.
 */
function astroBuild(cwd: string, out: string, env: Record<string, string>) {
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
function withSiteCopy(probe: (root: string) => void): void {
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

/** Slugs of the posts a production build publishes: every file in src/content/blog not marked `draft: true`. */
const publishedSlugs = () =>
  readdirSync('src/content/blog')
    .filter((file) => /\.mdx?$/.test(file))
    .filter(
      (file) =>
        !/^draft:\s*true\s*$/m.test(read('src/content/blog', file).split(/^---$/m)[1] ?? ''),
    )
    .map((file) => file.replace(/\.mdx?$/, ''))
    .sort();

const DOC_PAGES = [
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
  'docs/self-hosting/docker/index.html',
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

/**
 * The component file names of the `astro-island` elements on a built page, in document order.
 * Read from `component-url`, not `opts.name`: Astro names an island after the JSX tag that
 * rendered it, which is a local alias when a wrapper picks the island from a lookup.
 */
const hydratedIslands = (file: string) =>
  [...page('dist', file).querySelectorAll('astro-island')].map(
    (island) =>
      // A built island is /_astro/<Component>.<hash>.js.
      basename(island.getAttribute('component-url') ?? '').split('.')[0],
  );

/** The MDX source of the docs page built at `dist/<file>` (`docs/<id>/index.html`), or '' for a repo doc, which is plain Markdown. */
function docsSource(file: string): string {
  const id = file.replace(/^docs\//, '').replace(/\/index\.html$/, '');
  const mdx = join('src/content/docs', `${id}.mdx`);
  return existsSync(mdx) ? readFileSync(mdx, 'utf8') : '';
}

/** The source of the blog post built at `dist/<file>` (`blog/<slug>/index.html`), or undefined when the page is not a post. */
function blogSource(file: string): string | undefined {
  const slug = /^blog\/([^/]+)\/index\.html$/.exec(file)?.[1];
  if (!slug) return undefined;
  for (const extension of ['mdx', 'md']) {
    const path = join('src/content/blog', `${slug}.${extension}`);
    if (existsSync(path)) return readFileSync(path, 'utf8');
  }
  return undefined;
}

/**
 * The sorted, distinct islands of the demos a page's `<Walkthrough demo="...">` tags
 * name, mapped through the registry.
 */
function walkthroughIslands(source: string): string[] {
  const ids = [...source.matchAll(/<Walkthrough\b[^>]*?\bdemo=(?:"([^"]+)"|'([^']+)')/g)].map(
    (match) => match[1] ?? match[2] ?? '',
  );
  return [...new Set(ids.map((id) => demoEntry(id).island))].sort();
}

/** An element's text with whitespace collapsed and curly quotes made straight, as Markdown writes them. */
const textOf = (element: Element | null) => plain(element?.textContent ?? '');

function plain(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

/** Markdown inline text as a reader sees it: link text without targets, code and emphasis marks dropped. */
const inlineText = (markdown: string) =>
  plain(markdown.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, ''));

/** The lines of `markdown` outside fenced code blocks. */
function outsideFences(markdown: string): string[] {
  let fence: string | undefined;
  return markdown.split('\n').filter((line) => {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== undefined) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined;
      return false;
    }
    if (marker) fence = marker;
    return !marker;
  });
}

/**
 * What a Markdown export says, in the terms its HTML page can be checked against:
 * the title and description lines, the first prose paragraph and the h2s, plus any
 * MDX left unrendered (an import or a component line outside code).
 */
function exportShape(markdown: string) {
  const [title = '', , description = '', , ...body] = markdown.split('\n');
  const prose = outsideFences(body.join('\n'));
  const blocks = prose
    .join('\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim());
  const paragraph = blocks.find(
    (block) => block !== '' && !/^(?:#|\||[-*] |\d+\. |>|<)/.test(block),
  );
  return {
    title,
    description,
    firstParagraph: inlineText(paragraph ?? ''),
    h2s: prose.filter((line) => line.startsWith('## ')).map((line) => inlineText(line.slice(3))),
    componentOrImportLines: prose.filter((line) => /^import\s|^\s*<[A-Z]/.test(line)),
  };
}

describe('docs from the repository', () => {
  it('publishes local-mode.md and agents.md, and no contributor doc', () => {
    const docs = htmlFiles('dist').filter(
      (file) => file.startsWith('docs/') && file !== 'docs/index.html',
    );
    expect(docs).toEqual([...DOC_PAGES].sort());
    const everywhere = [
      read('dist', 'sitemap-0.xml'),
      read('dist', 'llms.txt'),
      read('dist', 'llms-full.txt'),
    ].join('\n');
    for (const contributor of ['architecture', 'testing', 'mcp-architecture', 'authoring']) {
      expect(everywhere, contributor).not.toMatch(new RegExp(`/docs/[a-z-]+/${contributor}[/.]`));
    }
    // Each Pagefind fragment is one indexed page: gzip, then a "pagefind_dcd" tag and JSON.
    const indexed = readdirSync('dist/pagefind/fragment')
      .map((file) => gunzipSync(readFileSync(join('dist/pagefind/fragment', file))).toString())
      .map((fragment) => JSON.parse(fragment.slice('pagefind_dcd'.length)).url as string)
      .sort();
    expect(indexed).toEqual(
      [
        ...DOC_PAGES.map((file) => `/${file.replace(/index\.html$/, '')}`),
        ...publishedSlugs().map((slug) => `/blog/${slug}/`),
      ].sort(),
    );
  });

  it('rewrites a link to a published doc to its page, and others to the file on GitHub', () => {
    const agents = page('dist', 'docs/agents/connect-an-agent/index.html');
    const hrefs = [...agents.querySelectorAll('article .docs-prose a[href]')].map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toContain('/docs/local-mode/overview/');
    expect(hrefs).toContain(
      'https://github.com/steamfield/openstudio/blob/main/docs/mcp-architecture.md',
    );
    expect(hrefs).toContain(
      'https://github.com/steamfield/openstudio/blob/main/apps/api/docs/mcp.md',
    );
    expect(hrefs.filter((href) => href?.endsWith('.md') && !href.startsWith('https://'))).toEqual(
      [],
    );
  });

  it('serves every docs page as Markdown that says what its HTML page says, and lists each in llms.txt', () => {
    const llms = read('dist', 'llms.txt');
    const shapes = DOC_PAGES.map((file) => {
      const markdown = `${file.replace(/\/index\.html$/, '')}.md`;
      expect(llms, markdown).toContain(absolute(`/${markdown}`));
      return [markdown, exportShape(read('dist', markdown))];
    });
    expect(shapes).toEqual(
      DOC_PAGES.map((file) => {
        const html = page('dist', file);
        return [
          `${file.replace(/\/index\.html$/, '')}.md`,
          {
            title: `# ${textOf(html.querySelector('h1'))}`,
            description: `> ${textOf(html.querySelector('article header p'))}`,
            firstParagraph: textOf(html.querySelector('article .docs-prose > p')),
            h2s: [...html.querySelectorAll('article .docs-prose h2')].map(textOf),
            componentOrImportLines: [],
          },
        ];
      }),
    );
  });

  it('writes only absolute link targets in the Markdown exports', () => {
    const exports = [
      'llms-full.txt',
      ...readdirSync('dist/docs', { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.md'))
        .map((file) => `docs/${file}`),
    ];
    expect(exports.length).toBe(DOC_PAGES.length + 1);
    const relative = exports.flatMap((file) =>
      // Fenced code is left as written by the export, so a `](` inside a schema isn't a link.
      [
        ...read('dist', file)
          .replace(/^```[^\n]*\n[\s\S]*?^```$/gm, '')
          .matchAll(/\]\(<?([^)\s>]+)|^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?$/gm),
      ]
        .map((match) => match[1] ?? match[2] ?? '')
        .filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target))
        .map((target) => `${file}: ${target}`),
    );
    expect(relative).toEqual([]);
  });

  it("nests the current page's headings under its link in the sidebar, and has no right rail", () => {
    const agents = page('dist', 'docs/agents/connect-an-agent/index.html');
    const nav = agents.querySelector('nav[aria-label="Docs"]');
    const current = nav?.querySelector('a[aria-current="page"]');
    expect(current?.getAttribute('href')).toBe('/docs/agents/connect-an-agent/');
    const outline = [...(current?.parentElement?.querySelectorAll('[data-toc] a') ?? [])].map((a) =>
      a.textContent?.trim(),
    );
    const headings = [
      ...agents.querySelectorAll('article .docs-prose h2, article .docs-prose h3'),
    ].map((h) => h.textContent?.trim());
    expect(headings.length).toBeGreaterThan(1);
    expect(outline.slice(0, headings.length)).toEqual(headings);
    expect(nav?.querySelectorAll('[data-toc]')).toHaveLength(1);
    expect(agents.querySelector('nav[aria-label="On this page"]')).toBeNull();
  });
});

describe('docs layout', () => {
  it('opens the docs home on the first walkthrough, then the three areas in order', () => {
    const home = page('dist', 'docs/index.html');
    const headings = [...home.querySelectorAll('main h2')];
    expect(headings.map((h2) => [h2.id, h2.textContent?.trim()])).toEqual([
      ['area-use', 'Use OpenStudio'],
      ['area-run', 'Run OpenStudio'],
      ['area-reference', 'Reference'],
    ]);
    expect(
      [...home.querySelectorAll('nav[aria-label="Documentation areas"] a')].map((a) =>
        a.getAttribute('href'),
      ),
    ).toEqual(['#area-use', '#area-run', '#area-reference']);
    const featured = home.querySelector('#area-use')?.closest('section')?.querySelector('h3 a');
    expect(featured?.getAttribute('href')).toBe(DOCS_HOME);
    expect(home.querySelector('main a.btn-primary')?.getAttribute('href')).toBe(DOCS_HOME);
    expect(home.querySelectorAll('main .btn-primary')).toHaveLength(1);
  });

  it('links every docs page from the docs home', () => {
    const home = page('dist', 'docs/index.html');
    const linked = new Set(
      [...home.querySelectorAll('main a[href]')].map((a) => a.getAttribute('href')),
    );
    const docs = htmlFiles('dist').filter(
      (file) =>
        file.startsWith('docs/') && file.endsWith('/index.html') && file !== 'docs/index.html',
    );
    const missing = docs
      .map((file) => `/${file.replace(/index\.html$/, '')}`)
      .filter((href) => !linked.has(href));
    expect(docs).toHaveLength(DOC_PAGES.length);
    expect(missing).toEqual([]);
  });

  it('keeps the docs home, with its inline chart stills, under 500 KB', () => {
    expect(statSync(join('dist', 'docs/index.html')).size).toBeLessThan(500 * 1024);
  });

  it('lists only sections that have pages in the sidebar and the area switcher', () => {
    const doc = page('dist', 'docs/get-started/what-openstudio-is/index.html');
    const sections = [...doc.querySelectorAll('nav[aria-label="Docs"] > div > p')].map((p) =>
      p.textContent?.trim(),
    );
    expect(sections).toEqual([
      'Get started',
      'Add your data',
      'Make the chart',
      'Style',
      'Share',
      'The assistant',
    ]);
    const switcher = [...doc.querySelectorAll('nav[aria-label="Docs areas"] a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(switcher).toEqual(['Use OpenStudio', 'Run OpenStudio', 'Reference']);
  });

  // That the frontmatter date wins over the commit date is pinned in src/lib/last-updated.test.ts.
  it('shows "Last updated" from the frontmatter date, under the article and outside the search index', () => {
    const doc = page('dist', 'docs/get-started/what-openstudio-is/index.html');
    const line = doc.querySelector('article [data-last-updated]');
    expect(line?.textContent?.trim()).toBe('Last updated 2026-12-06');
    expect(line?.hasAttribute('data-pagefind-ignore')).toBe(true);
  });

  it('shows the last commit date for a page with no frontmatter date, and leaves the line out of a shallow clone', () => {
    const source = 'src/content/docs/chart-types/list.mdx';
    const shallow = spawnSync('git', ['rev-parse', '--is-shallow-repository'], {
      encoding: 'utf8',
    });
    const committed = spawnSync('git', ['log', '-1', '--format=%cs', '--', source], {
      encoding: 'utf8',
    });
    const expected = shallow.stdout.trim() === 'true' ? undefined : committed.stdout.trim();
    const line = page('dist', 'docs/chart-types/list/index.html').querySelector(
      'article [data-last-updated]',
    );
    expect(line?.textContent?.trim()).toBe(expected ? `Last updated ${expected}` : undefined);
  });
});

describe('adding a docs page', () => {
  it('fails the build naming the file when its section is not in docsAreas', () => {
    withSiteCopy((root) => {
      writeFileSync(
        join(root, 'src/content/docs/get-started/probe-page.mdx'),
        '---\ntitle: Probe page\ndescription: A page in a section that does not exist.\nsection: comparison\n---\n\nProbe body.\n',
      );
      const built = astroBuild(root, join(root, 'dist'), {
        OPENSTUDIO_REPO_ROOT: resolve('../..'),
      });
      const output = `${built.stdout}\n${built.stderr}`;
      expect(built.status, output).not.toBe(0);
      expect(output).toContain(
        'src/content/docs/get-started/probe-page.mdx has section "comparison". Use one of: get-started,',
      );
    });
  });
});

describe('the whole site', () => {
  it('has no broken internal links, anchors or images', () => {
    const broken: string[] = [];
    // Each target's ids, parsed once: a parse per anchor link keeps hundreds of documents in the window.
    const ids = new Map<string, Set<string>>();
    const idsIn = (target: string) => {
      let found = ids.get(target);
      if (!found) {
        found = new Set(
          Array.from(page('dist', target).querySelectorAll('[id]'), (element) => element.id),
        );
        ids.set(target, found);
      }
      return found;
    };
    for (const file of htmlFiles('dist')) {
      const doc = page('dist', file);
      const self = `/${file.replace(/index\.html$/, '')}`;
      for (const link of doc.querySelectorAll('a[href], img[src]')) {
        const href = link.getAttribute('href') ?? link.getAttribute('src') ?? '';
        if (href.startsWith('/app/')) continue; // The editor is assembled in phase 4.
        if (!href.startsWith('/') && !href.startsWith('#')) continue;
        const [path = '', hash] = (href.startsWith('#') ? `${self}${href}` : href).split('#');
        const target = path.endsWith('/') ? `${path}index.html` : path;
        if (!existsSync(join('dist', target))) broken.push(`${file}: ${href}`);
        else if (hash && target.endsWith('.html') && !idsIn(target).has(decodeURIComponent(hash)))
          broken.push(`${file}: ${href} (no #${hash})`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('names OpenStudio on every page, and OpenChart only in links to it', () => {
    const problems: string[] = [];
    for (const file of htmlFiles('dist')) {
      const doc = page('dist', file);
      for (const link of doc.querySelectorAll(`a[href^="${site.openchartUrl}"]`)) link.remove();
      const text = visibleText(doc);
      if (!text.includes('OpenStudio')) problems.push(`${file}: no "OpenStudio"`);
      const leftover = text.match(/.{0,40}OpenChart.{0,40}/g);
      if (leftover) problems.push(`${file}: ${leftover.join(' | ')}`);
    }
    expect(problems).toEqual([]);
  });

  it('keeps the themes island static chunk graph free of OpenChart', () => {
    const home = page('dist', 'index.html');
    const island = [...home.querySelectorAll('astro-island')].find(
      (element) => JSON.parse(element.getAttribute('opts') ?? '{}').name === 'ThemesCarousel',
    );
    const entry = island?.getAttribute('component-url');
    if (!entry) throw new Error('Missing themes island entry');
    const reached = new Map<string, string>();
    const pending = [entry.slice(1)];
    for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
      if (reached.has(file)) continue;
      const source = read('dist', file);
      reached.set(file, source);
      for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*)["'](\.[^"']+\.js)["']/g)) {
        pending.push(new URL(match[1] ?? '', `https://dist.invalid/${file}`).pathname.slice(1));
      }
    }
    // This diagnostic is emitted by OpenChart's chart engine, including when
    // bundled into a generically named shared chunk rather than chart.*.js.
    expect(
      [...reached]
        .filter(([, source]) => source.includes('encoding.key is ignored on bars'))
        .map(([file]) => file),
    ).toEqual([]);
  });

  it('hydrates only islands the demo registry names', () => {
    const registered = new Set(demoEntries.map((entry) => entry.island));
    const unregistered = htmlFiles('dist').flatMap((file) =>
      hydratedIslands(file)
        .filter((island) => !registered.has(island))
        .map((island) => `${file}: ${island}`),
    );
    expect(unregistered).toEqual([]);
  });

  it('hydrates every landing demo on the landing page, and no island off the landing, docs and blog pages', () => {
    expect([...new Set(hydratedIslands('index.html'))].sort()).toEqual(
      demoEntries
        .filter((entry) => entry.kind === 'landing' || entry.kind === 'transcript')
        .map((entry) => entry.island)
        .sort(),
    );
    const elsewhere = htmlFiles('dist').filter(
      (file) => file !== 'index.html' && !file.startsWith('docs/') && !blogSource(file),
    );
    expect(elsewhere.length).toBeGreaterThan(0);
    expect(
      elsewhere.flatMap((file) => hydratedIslands(file).map((island) => `${file}: ${island}`)),
    ).toEqual([]);
  });

  it('hydrates on a blog post only its figures’ islands, and nothing on a post without figures', () => {
    const posts = htmlFiles('dist').filter((file) => blogSource(file) !== undefined);
    expect(posts.length).toBeGreaterThan(0);
    expect(
      posts.flatMap((file) =>
        blogIslandProblems(file, hydratedIslands(file), blogSource(file) ?? '', demoEntries),
      ),
    ).toEqual([]);
  });

  it('loads OpenChart’s stylesheet on no blog post without a figure', () => {
    const plain = htmlFiles('dist').filter(
      (file) => blogSource(file) !== undefined && !hasFigures(blogSource(file) ?? ''),
    );
    expect(plain.length).toBeGreaterThan(0);
    const withChartStyles = plain.filter((file) =>
      [...page('dist', file).querySelectorAll('link[rel="stylesheet"]')].some((link) =>
        // `oc-transitioning` is a class OpenChart's stylesheet styles and the site's own does not.
        read('dist', (link.getAttribute('href') ?? '').slice(1)).includes('oc-transitioning'),
      ),
    );
    expect(withChartStyles).toEqual([]);
  });

  it('hydrates on a docs page exactly the islands its Walkthroughs name', () => {
    const docsPages = htmlFiles('dist').filter(
      (file) =>
        file.startsWith('docs/') && file.endsWith('/index.html') && file !== 'docs/index.html',
    );
    const mismatches = docsPages.flatMap((file) => {
      const expected = walkthroughIslands(docsSource(file));
      const actual = [...new Set(hydratedIslands(file))].sort();
      return JSON.stringify(actual) === JSON.stringify(expected)
        ? []
        : [`${file}: hydrates [${actual}], its MDX names [${expected}]`];
    });
    expect(docsPages.length).toBeGreaterThan(0);
    expect(mismatches).toEqual([]);
  });

  it('hydrates no island on the docs home', () => {
    expect(hydratedIslands('docs/index.html')).toEqual([]);
  });

  it('reads the islands a page names from its Walkthrough tags, whatever the quotes or line breaks', () => {
    const source = [
      '<Walkthrough demo="landing/refine" />',
      "<Walkthrough\n  title='x'\n  demo='landing/tables'\n/>",
      '<WalkthroughNote demo="landing/data" />',
    ].join('\n\n');
    expect(walkthroughIslands(source)).toEqual(['RefineDemo', 'TablesDemo']);
    expect(() => walkthroughIslands('<Walkthrough demo="docs/nowhere" />')).toThrow(
      'There is no demo named "docs/nowhere".',
    );
  });

  it('links Docs, Blog and GitHub in the header, and the editor from its outlined button', () => {
    for (const file of ['index.html', DOC_PAGES[0] ?? '', 'blog/index.html']) {
      const nav = page('dist', file).querySelector('header nav[aria-label="Main"]');
      const links = [...(nav?.querySelectorAll('a') ?? [])].map((a) => [
        a.textContent
          ?.replace(/\s+/g, ' ')
          .trim()
          .replace(/ \d.*$/, ''),
        a.getAttribute('href'),
      ]);
      expect(links, file).toEqual([
        ['Docs', '/docs/'],
        ['Blog', '/blog/'],
        // The star button's text is "Star" and its count, or "Star stars" when the count is unknown.
        [expect.stringMatching(/^Star\b/), site.repo],
        ['Open the editor', site.editorUrl],
      ]);
      const editor = nav?.querySelector(`a[href="${site.editorUrl}"]`);
      expect(editor?.textContent?.trim()).toBe('Open the editor');
      expect(editor?.classList.contains('btn-primary')).toBe(false);
    }
  });

  it("renders the landing page's headline, primary button, run section and social card", () => {
    const home = page('dist', 'index.html');
    expect(home.querySelector('h1')?.textContent?.trim()).toBe(landingCopy.headline);
    const primary = [...home.querySelectorAll('main a.btn-primary')];
    expect(primary[0]?.getAttribute('href')).toBe(site.editorUrl);
    expect(home.querySelector('#run-title')?.textContent?.trim()).toBe(landingCopy.headings.run);
    const tabs = [...home.querySelectorAll('#run [role="tab"]')].map((tab) =>
      tab.textContent?.trim(),
    );
    expect(tabs).toEqual(landingCopy.run.map((option) => option.label));
    const browserLink = home.querySelector('#run-browser a');
    expect(browserLink?.getAttribute('href')).toBe(site.editorUrl);
    expect(browserLink?.textContent?.trim()).toBe('studio.steamfield.io/app');
    const footerEditor = [...home.querySelectorAll('footer a')].find(
      (link) => link.textContent?.trim() === 'Open the editor',
    );
    expect(footerEditor?.getAttribute('href')).toBe(site.editorUrl);
    expect(home.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
      absolute('/og-image.png'),
    );
    expect(readFileSync('dist/og-image.png').subarray(1, 4).toString()).toBe('PNG');
  });

  it('links portable charts and rendering from code to OpenChart in their landing sections', () => {
    const home = page('dist', 'index.html');
    const text = (node: Element | null | undefined) =>
      node?.textContent?.replace(/\s+/g, ' ').trim();
    const sentence = (parts: LinkedCopyPart[]) =>
      parts.map((part) => (typeof part === 'string' ? part : part.text)).join('');
    const portabilityText = sentence(agentsPortability);
    const portability = [...home.querySelectorAll('#agents p')].find(
      (paragraph) => text(paragraph) === portabilityText,
    );
    expect(text(portability)).toBe(portabilityText);
    expect(
      [...(portability?.querySelectorAll('a') ?? [])].map((link) => ({
        text: text(link),
        href: link.getAttribute('href'),
      })),
    ).toEqual([
      { text: 'OpenChart', href: site.openchartUrl },
      { text: 'download the project', href: '/docs/project-format/studio-json/' },
    ]);
    expect(existsSync(join('dist', '/docs/project-format/studio-json/', 'index.html'))).toBe(true);
    // Directly above the link to the agent docs.
    expect(text(portability?.nextElementSibling)).toBe('Connect your own agent to local mode');

    const developerText = sentence(landingCopy.runDeveloper);
    const developer = [...home.querySelectorAll('#run p')].find(
      (paragraph) => text(paragraph) === developerText,
    );
    expect(text(developer)).toBe(developerText);
    // Directly under the run tabs, so it shows for every tab. The tabs' own script sits between.
    const beforeDeveloper = [...(developer?.parentElement?.children ?? [])]
      .slice(0, [...(developer?.parentElement?.children ?? [])].indexOf(developer as Element))
      .filter((element) => element.tagName !== 'SCRIPT')
      .at(-1);
    expect(beforeDeveloper?.matches('[data-part="tabs"]')).toBe(true);
    expect(developer?.closest('[role="tabpanel"]')).toBeNull();
    expect(
      [...(developer?.querySelectorAll('a') ?? [])].map((link) => ({
        text: text(link),
        href: link.getAttribute('href'),
      })),
    ).toEqual([{ text: 'OpenChart', href: site.openchartUrl }]);
  });

  it('shows the finished agents session and its final chart to a reader without JavaScript', () => {
    const agents = page('dist', 'index.html').querySelector('#agents');
    const text = (node: Element | null | undefined) =>
      (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const transcript = agents?.querySelector('[role="group"][aria-label="Assistant session"]');
    expect(
      [...(transcript?.querySelectorAll('p') ?? [])]
        .map(text)
        .filter((line) => line.startsWith('You: ')),
    ).toEqual(
      [
        findDataTurn.question,
        suggestTurn.request,
        rangeTurn.request,
        highlightTurn.request,
        titleTurn.request,
      ].map((request) => `You: ${request}`),
    );
    const title = 'Renewables grew from 10% to 14.8% of the world’s energy';
    expect(
      [...(transcript?.querySelectorAll('ul[aria-label="What changed"]') ?? [])].map((list) =>
        [...list.querySelectorAll('li')].map(text),
      ),
    ).toEqual([
      ['Use OpenData data'],
      ['Change chart type to Line'],
      ['Add the range “Pandemic”'],
      ['Highlight Renewables'],
      [`Set the title to “${title}”`],
      ['Set the source to “Our World in Data via OpenData (eia/electricity-generation)”'],
    ]);
    expect(
      [...(agents?.querySelectorAll('p') ?? [])]
        .map(text)
        .filter((line) => line.startsWith('Undo')),
    ).toEqual([`Undo: Assistant: Set the title to “${title}”`]);
    const chart = agents?.querySelector('figure[aria-label="Chart the assistant is changing"]');
    expect(
      [...(chart?.querySelectorAll('[role="img"]') ?? [])].map((drawing) =>
        drawing.getAttribute('aria-label'),
      ),
    ).toEqual([
      expect.stringMatching(
        new RegExp(`^Line chart showing ${title} across 10 categories with 5 series`),
      ),
    ]);
  });

  it('builds an unknown path into a 404 page that search engines skip', () => {
    const notFound = page('dist', '404.html');
    expect(notFound.querySelector('h1')?.textContent?.trim()).toBe('Page not found');
    expect(notFound.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
  });
});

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

  it('fails a production build without a PostHog key, naming the variable', () => {
    const out = mkdtempSync(join(tmpdir(), 'openstudio-prod-'));
    try {
      const built = astroBuild('.', out, { WORKERS_CI_BRANCH: 'main', PUBLIC_POSTHOG_KEY: '' });
      expect(built.status).not.toBe(0);
      expect(`${built.stdout}\n${built.stderr}`).toContain(
        'PUBLIC_POSTHOG_KEY is not set for a production build',
      );
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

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

  it('reads the key and host from a .env file, for the production guard and connect-src', () => {
    withSiteCopy((root) => {
      const host = 'https://eu.posthog-probe.example';
      writeFileSync(
        join(root, '.env'),
        `PUBLIC_POSTHOG_KEY=openstudio-env-probe-key\nPUBLIC_POSTHOG_HOST=${host}\n`,
      );
      const built = astroBuild(root, join(root, 'dist'), {
        OPENSTUDIO_REPO_ROOT: resolve('../..'),
        WORKERS_CI_BRANCH: 'main',
      });
      expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0);
      expect(directive(policyIn(join(root, 'dist'), 'index.html'), 'connect-src')).toBe(
        `connect-src 'self' ${host} https://api.github.com`,
      );
    });
  });
});

describe('landing demo kit output', () => {
  it('renders the measured Desktop and Phone stills that Publish.astro supplies', async () => {
    const project = sampleProject(PUBLISH_SAMPLE);
    const [phone, , desktop] = await previewFrames(project);
    const phoneOptions = {
      width: phone.width,
      height: phone.height,
      chromeLayout: 'subtract',
      idPrefix: 'publish-phone',
    };
    const expected = await Promise.all([
      measuredSvg(project, { width: desktop.width, idPrefix: 'publish' }),
      measuredSvg(project, phoneOptions),
    ]);
    const doc = page('dist', 'index.html');
    const publish = doc.getElementById('publish');
    const drawn = ['wide', 'phone'].map((size) =>
      publish?.querySelector(`.publish-fallback-${size} svg`),
    );
    const sizeOf = (svg: { getAttribute(name: string): string | null } | null | undefined) => ({
      width: svg?.getAttribute('width'),
      height: svg?.getAttribute('height'),
      viewBox: svg?.getAttribute('viewBox'),
    });
    expect(drawn.map(sizeOf)).toEqual(
      expected.map((svg) => {
        const rendered = new window.DOMParser().parseFromString(svg, 'image/svg+xml');
        return sizeOf(rendered.documentElement);
      }),
    );
  });

  it('emits the segmented-row and still base rules once across the built CSS', () => {
    const css = readdirSync('dist/_astro')
      .filter((file) => file.endsWith('.css'))
      .map((file) => read('dist/_astro', file))
      .join('\n');
    expect({
      segment: [...css.matchAll(/\.demo-segment\{[^}]*cursor:pointer[^}]*\}/g)].map(
        () => '.demo-segment',
      ),
      // Match the base selector itself, excluding the phone desk's contextual width override.
      still: css.match(/(?<=[{}])\.demo-fallback svg\{/g),
    }).toEqual({ segment: ['.demo-segment'], still: ['.demo-fallback svg{'] });
  });
});
