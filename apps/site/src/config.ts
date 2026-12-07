import type { DocsArea } from './lib/docs-types';

// Public product metadata: identity, navigation, the docs areas and the blog
// tags. The landing page's own copy lives in src/landing/copy.ts.

export type Link = { label: string; href: string };

const repo = 'https://github.com/steamfield/openstudio';
/** The editor, on the same origin (plans/deliver-landing-site.md, Decision 1). */
const editorUrl = '/app/';
/** The engine every chart is drawn with. */
const openchartUrl = 'https://openchart.steamfield.io';

/** Where "Make your first chart" links go: the first page a new reader needs. */
export const DOCS_HOME = '/docs/get-started/make-your-first-chart/';

export const site = {
  name: 'OpenStudio',
  tagline: 'A chart and table editor for newsroom graphics desks',
  description:
    'OpenStudio is a free, open-source chart and table editor. Import a spreadsheet, click any part of the chart to change it, and export a PNG, an SVG or an embed that runs without a server.',
  /** Absolute production URL: canonicals, the sitemap, OG images and llms.txt use it. */
  url: 'https://studio.steamfield.io',
  editorUrl,
  repo,
  /** The repository as "owner/name", for the star button and its count. */
  repoName: new URL(repo).pathname.slice(1),
  openchartUrl,
  /** Header links after Docs, in order (the GitHub star button follows them). Every entry renders, so list built pages only. */
  nav: [{ label: 'Blog', href: '/blog/' }] as Link[],
  /** Footer link columns. */
  footer: [
    {
      title: 'Docs',
      links: [
        { label: 'Make your first chart', href: DOCS_HOME },
        { label: 'llms.txt', href: '/llms.txt' },
      ],
    },
    {
      title: 'Read',
      links: [
        { label: 'Blog', href: '/blog/' },
        { label: 'RSS', href: '/blog/rss.xml' },
      ],
    },
    {
      title: 'Project',
      links: [
        { label: 'Open the editor', href: editorUrl },
        { label: 'GitHub', href: repo },
        { label: 'Built on OpenChart', href: openchartUrl },
      ],
    },
  ] as { title: string; links: Link[] }[],
  license: 'Apache-2.0',
};

/** One blog tag: the id a post lists in its `tags` frontmatter and the label its tag page shows. */
export type BlogTag = { readonly id: string; readonly label: string };

/**
 * The blog's tags, in display order. A post may use only these ids: the blog
 * schema rejects any other and lists the valid ones. Add a tag here first.
 */
export const blogTags = [
  { id: 'releases', label: 'Releases' },
  { id: 'newsrooms', label: 'Newsrooms' },
  { id: 'agents', label: 'Agents' },
  { id: 'self-hosting', label: 'Self-hosting' },
] as const satisfies readonly BlogTag[];

/** A tag id from `blogTags`. */
export type BlogTagId = (typeof blogTags)[number]['id'];

/**
 * The docs areas and their sidebar sections, in display order. A page's `section`
 * frontmatter must be one of these section ids. A section with no pages yet is
 * left out of the sidebar, area switcher, docs home and search groups.
 */
export const docsAreas = [
  {
    id: 'use',
    label: 'Use OpenStudio',
    sections: [
      { id: 'get-started', label: 'Get started' },
      { id: 'add-data', label: 'Add your data' },
      { id: 'make-the-chart', label: 'Make the chart' },
      { id: 'style', label: 'Style' },
      { id: 'share', label: 'Share' },
      { id: 'assistant', label: 'The assistant' },
      // Transitional: today's editor/*.mdx pages carry it until the rewrite moves them
      // (the last, editor/assistant.mdx, in phase 7 of plan 27), which deletes this entry.
      // tests/build.test.ts fails if it outlives its pages.
      { id: 'editor', label: 'The editor (being rewritten)' },
    ],
  },
  {
    id: 'run',
    label: 'Run OpenStudio',
    sections: [
      { id: 'choose-how-to-run', label: 'Choose how to run it' },
      { id: 'self-hosting', label: 'Self-hosting' },
      { id: 'local-mode', label: 'Local mode' },
      { id: 'agents', label: 'Agents' },
      { id: 'configuration', label: 'Configuration' },
    ],
  },
  {
    id: 'reference',
    label: 'Reference',
    sections: [
      { id: 'chart-types', label: 'Chart types' },
      { id: 'operations', label: 'Operations' },
      { id: 'project-format', label: 'Project format' },
    ],
  },
] as const satisfies readonly DocsArea[];

/** Every docs section id, across all areas. */
export type SectionId = (typeof docsAreas)[number]['sections'][number]['id'];

if (!['https:', 'http:'].includes(new URL(site.url).protocol)) {
  throw new Error('Set site.url to an absolute HTTP or HTTPS production URL.');
}
