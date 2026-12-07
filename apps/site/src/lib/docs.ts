/**
 * Pure docs rules over DocPage values: which area a section belongs to, the
 * sidebar and area switcher, the pager, the outline, and the Markdown and
 * llms.txt exports. Routes pass in pages from collection.ts, so none of this
 * needs the Astro runtime.
 */
import { docsAreas, site } from '../config';
import type {
  AreaId,
  DocPage,
  DocsLayoutProps,
  Heading,
  NavArea,
  NavItem,
  NavSection,
} from './docs-types';
import { mapMarkdownLinks } from './markdown-links';
import { type ComponentRenderer, mdxToMarkdown } from './mdx-markdown';
import { isRelativeLink, rewriteRepoLink } from './repo-links';
import { chartTypeListMarkdown } from './studio-chart-types';
import { operationReferenceMarkdown } from './studio-operations';
import { registeredWalkthroughs, walkthroughRenderer } from './walkthrough-markdown';

/** Thrown when two docs files produce the same page id. */
export class DuplicatePageError extends Error {}

/** Thrown when a section id is not declared in `docsAreas`. */
export class UnknownSectionError extends Error {}

/** Thrown when llms.txt's start list names a page id that no page has. */
export class UnknownStartPageError extends Error {}

/** A page's id and the file it came from, for duplicate checks. */
export type PageSource = { id: string; file: string };

const SECTION_ORDER: readonly string[] = docsAreas.flatMap((area) =>
  area.sections.map((section) => section.id),
);

/** The site route of a docs page. */
export const docHref = (id: string) => `/docs/${id}/`;

/** The route of a docs page's Markdown export. */
export const markdownHref = (id: string) => `/docs/${id}.md`;

/**
 * Checks a docs file's `section` frontmatter before anything else reads it.
 *
 * @throws {UnknownSectionError} Naming the file when no area in `docsAreas` declares the section.
 */
export function assertSection(section: string, file: string): void {
  if (SECTION_ORDER.includes(section)) return;
  throw new UnknownSectionError(
    `${file} has section "${section}". Use one of: ${SECTION_ORDER.join(', ')}.`,
  );
}

/**
 * The area a section belongs to.
 *
 * @throws {UnknownSectionError} When no area in `docsAreas` declares the section.
 */
export function areaOf(section: string): AreaId {
  const area = docsAreas.find((candidate) =>
    candidate.sections.some((entry) => entry.id === section),
  );
  if (!area) {
    throw new UnknownSectionError(
      `Section "${section}" is not in docsAreas. Use one of: ${SECTION_ORDER.join(', ')}.`,
    );
  }
  return area.id;
}

/** Sidebar order: section position in `docsAreas`, then `order`, then title. */
function byNavOrder(a: DocPage, b: DocPage): number {
  return (
    SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) ||
    a.order - b.order ||
    a.title.localeCompare(b.title)
  );
}

function navItem(page: DocPage): NavItem {
  return { id: page.id, label: page.sidebarLabel ?? page.title, href: docHref(page.id) };
}

/** The sidebar of one area: its sections that have pages, in `docsAreas` order, each sorted. */
export function docsNav(pages: readonly DocPage[], area: AreaId): NavSection[] {
  const sections = docsAreas.find((candidate) => candidate.id === area)?.sections ?? [];
  const sorted = [...pages].sort(byNavOrder);
  return sections
    .map((section) => ({
      id: section.id,
      label: section.label,
      items: sorted.filter((page) => page.section === section.id).map(navItem),
    }))
    .filter((section) => section.items.length > 0);
}

/** The area switcher: every area that has pages, linking to its first page. */
export function docsAreasNav(pages: readonly DocPage[]): NavArea[] {
  return docsAreas.flatMap((area) => {
    const sections = docsNav(pages, area.id);
    const first = sections[0]?.items[0];
    return first ? [{ id: area.id, label: area.label, href: first.href, sections }] : [];
  });
}

/** The previous and next pages in sidebar order within the page's area; undefined at either end. */
export function pageLinks(
  pages: readonly DocPage[],
  id: string,
): { prev: NavItem | undefined; next: NavItem | undefined } {
  const page = pages.find((candidate) => candidate.id === id);
  if (!page) return { prev: undefined, next: undefined };
  const items = docsNav(pages, page.area).flatMap((section) => section.items);
  const index = items.findIndex((item) => item.id === id);
  return { prev: items[index - 1], next: items[index + 1] };
}

/** One of the docs home's two tracks: who it is for and where to start. */
export type HomeTrack = { id: AreaId; label: string; audience: string; first: NavItem[] };

/** The docs home: the Use and Run tracks, then every Reference page as one list. */
export type DocsHome = { tracks: HomeTrack[]; reference: NavItem[] };

/** How many pages a track shows on the docs home. */
const TRACK_PAGE_COUNT = 3;

/** The areas the docs home shows as tracks; Reference follows them as one list. */
const HOME_TRACKS: readonly AreaId[] = ['use', 'run'];

/** The one sentence each area opens with on the docs home and in llms.txt: who it is for. */
export const AREA_AUDIENCE: Readonly<Record<AreaId, string>> = {
  use: 'For people who make charts and tables in the editor, from a first chart to a published one.',
  run: 'For whoever sets OpenStudio up for themselves or a team: self-hosting, local mode and agents.',
  reference:
    'For anyone who needs the exact details: every chart type, every operation and the saved project format.',
};

/**
 * What the docs home lists. A track or list with no pages is left out, like any
 * empty section elsewhere in the docs.
 */
export function docsHome(pages: readonly DocPage[]): DocsHome {
  const itemsOf = (area: AreaId) => docsNav(pages, area).flatMap((section) => section.items);
  const tracks = docsAreas.flatMap((area): HomeTrack[] => {
    const first = itemsOf(area.id).slice(0, TRACK_PAGE_COUNT);
    return HOME_TRACKS.includes(area.id) && first.length > 0
      ? [{ id: area.id, label: area.label, audience: AREA_AUDIENCE[area.id], first }]
      : [];
  });
  return { tracks, reference: itemsOf('reference') };
}

/** The "On this page" outline: h2 and h3 headings only. */
export function outline(
  headings: readonly { depth: number; slug: string; text: string }[],
): Heading[] {
  return headings.flatMap(({ depth, slug, text }) =>
    depth === 2 || depth === 3 ? [{ depth, slug, text }] : [],
  );
}

/** Everything the docs layout needs for one page, given every published page. */
export function docsLayoutProps(
  pages: readonly DocPage[],
  page: DocPage,
  headings: readonly { depth: number; slug: string; text: string }[],
): DocsLayoutProps {
  const { prev, next } = pageLinks(pages, page.id);
  return {
    page: { ...page, path: docHref(page.id), markdown: markdownHref(page.id) },
    areas: docsAreasNav(pages),
    nav: docsNav(pages, page.area),
    outline: outline(headings),
    prev,
    next,
  };
}

/**
 * Checks that no two docs files share a page id.
 *
 * @throws {DuplicatePageError} Naming the id and both files.
 */
export function assertUniqueIds(sources: readonly PageSource[]): void {
  const seen = new Map<string, string>();
  for (const { id, file } of sources) {
    const earlier = seen.get(id);
    if (earlier) {
      throw new DuplicatePageError(
        `Docs page id "${id}" comes from both ${earlier} and ${file}. Change a section or slug.`,
      );
    }
    seen.set(id, file);
  }
}

/** Components that MDX pages render from code, and the Markdown each exports as. */
const GENERATED_COMPONENTS: Readonly<Record<string, ComponentRenderer>> = {
  ChartTypeList: () => chartTypeListMarkdown(),
  OperationList: () => operationReferenceMarkdown(site.openchartUrl),
  Walkthrough: walkthroughRenderer(registeredWalkthroughs),
};

/**
 * The Markdown served at /docs/<id>.md: the title, the description as a quote,
 * the body, then the "Last updated" line when the HTML page has one (it goes
 * last, as on the page). Repo docs lose their own h1; MDX pages lose their
 * import block and render their generated components.
 * Every link is absolute, since the file is read away from the site: a repo doc's
 * relative links go where the HTML page's do (`repoPages`, docs-relative file to
 * page id), and site paths and anchors gain the site's origin.
 */
export function toMarkdownExport(
  page: DocPage,
  body: string,
  repoPages: ReadonlyMap<string, string>,
  lastUpdated?: string,
): string {
  const content =
    page.source === 'site-mdx'
      ? mdxToMarkdown(body, { page: page.id, components: GENERATED_COMPONENTS })
      : body.replace(/^\s*# .*(?:\n|$)/, '');
  const linked = mapMarkdownLinks(content.trim(), (href) => exportHref(href, page, repoPages));
  const updated = lastUpdated === undefined ? '' : `\n\nLast updated ${lastUpdated}`;
  return `# ${page.title}\n\n> ${page.description}\n\n${linked}${updated}\n`;
}

/** A link target in `page`'s export as an absolute URL. */
function exportHref(href: string, page: DocPage, repoPages: ReadonlyMap<string, string>): string {
  const pageUrl = new URL(docHref(page.id), site.url);
  if (page.repoFile !== undefined && isRelativeLink(href)) {
    return new URL(rewriteRepoLink(href, repoPages, page.repoFile), pageUrl).href;
  }
  return new URL(href, pageUrl).href;
}

/** A page's Markdown export as an absolute URL. */
const markdownUrl = (id: string) => new URL(markdownHref(id), site.url).href;

/** The pages llms.txt tells each area's reader to start with, in order. */
export const START_PAGES: Readonly<Record<string, readonly string[]>> = {
  use: ['get-started/make-your-first-chart', 'get-started/where-your-charts-are-saved'],
  run: ['agents/connect-an-agent', 'self-hosting/docker', 'local-mode/overview'],
  reference: ['chart-types/list', 'operations/list', 'project-format/studio-json'],
};

/**
 * llms.txt: the product summary, then each area in order (Use, Run, Reference)
 * with who it is for, the pages to start with (`startPages`), and every page by
 * section with its Markdown URL.
 *
 * @throws {UnknownStartPageError} Naming the id when a start page does not exist.
 */
export function llmsIndex(
  pages: readonly DocPage[],
  startPages: Readonly<Record<string, readonly string[]>> = START_PAGES,
): string {
  const sorted = [...pages].sort(byNavOrder);
  const areas = docsAreasNav(pages).map((area) => {
    const start = (startPages[area.id] ?? []).map((id) => {
      const target = pages.find((candidate) => candidate.id === id);
      if (target === undefined) {
        throw new UnknownStartPageError(
          `llms.txt starts ${area.id} with "${id}", but no docs page has that id. Fix START_PAGES in docs.ts.`,
        );
      }
      return `[${target.title}](${markdownUrl(id)})`;
    });
    const sections = area.sections.map((section) => {
      const lines = sorted
        .filter((page) => page.section === section.id)
        .map((page) => `- [${page.title}](${markdownUrl(page.id)}): ${page.description}`);
      return `### ${section.label}\n\n${lines.join('\n')}`;
    });
    const intro = `${AREA_AUDIENCE[area.id]}\n\nStart with: ${start.join(', ')}.`;
    return `## ${area.label}\n\n${intro}\n\n${sections.join('\n\n')}`;
  });
  return `# ${site.name}\n\n> ${site.tagline}\n\n${areas.join('\n\n')}\n`;
}

/** llms-full.txt: every page's Markdown export, in sidebar order across areas. */
export function llmsFull(
  entries: readonly { page: DocPage; body: string; lastUpdated?: string | undefined }[],
  repoPages: ReadonlyMap<string, string>,
): string {
  const exports = [...entries]
    .sort((a, b) => byNavOrder(a.page, b.page))
    .map((entry) => toMarkdownExport(entry.page, entry.body, repoPages, entry.lastUpdated));
  return `# ${site.name}\n\n> ${site.tagline}\n\n${exports.join('\n')}`;
}
