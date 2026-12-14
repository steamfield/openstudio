// The whole built site: links and anchors, island hydration, the landing page, a 404 and the landing demo kit output.
// Acceptance tests over the real build in dist/ (`bun run build` runs them after `astro build`); shared readers and probe builds are in build.test-support.ts.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { site } from '../../src/config';
import { blogIslandProblems, hasFigures } from '../../src/demo/blog-islands';
import { demoEntries, demoEntry } from '../../src/demo/registry';
import {
  agentsPortability,
  findDataTurn,
  highlightTurn,
  rangeTurn,
  suggestTurn,
  titleTurn,
} from '../../src/landing/agents';
import { type LinkedCopyPart, landingCopy } from '../../src/landing/copy';
import { PUBLISH_SAMPLE } from '../../src/landing/publish';
import { type StaticSvgOptions, sampleProject } from '../../src/lib/studio-demo';
import { measuredSvg, previewFrames } from '../../src/lib/studio-export';
import {
  absolute,
  DOC_PAGES,
  htmlFiles,
  installBuildWindow,
  page,
  read,
  window,
} from './build.test-support';

installBuildWindow();

/** The page's visible text: the body without scripts, styles or templates. */
function visibleText(doc: Document): string {
  const body = doc.body.cloneNode(true) as HTMLElement;
  for (const node of body.querySelectorAll('script, style, template, noscript')) node.remove();
  return (body.textContent ?? '').replace(/\s+/g, ' ');
}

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

describe('landing demo kit output', () => {
  it('renders the measured Desktop and Phone stills that Publish.astro supplies', async () => {
    const project = sampleProject(PUBLISH_SAMPLE);
    const [phone, , desktop] = await previewFrames(project);
    const phoneOptions: StaticSvgOptions = {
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
