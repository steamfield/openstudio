/**
 * The only module that imports astro:content. Turns the repoDocs and siteDocs
 * collections into one list of DocPage entries and enforces the rules that
 * need the file path: a site page's folder is its section, and no two files
 * share a page id. Turns the blog collection into BlogPost entries and checks
 * each post's related pages against the docs.
 */

import { type CollectionEntry, getCollection, render } from 'astro:content';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { BlogPost } from './blog-types';
import { areaOf, assertSection, assertUniqueIds } from './docs';
import type { DocPage } from './docs-types';
import { lastUpdated } from './last-updated';
import { repoPages } from './repo-docs';

/** One published page: its metadata, its source text and a way to render it. */
export type PageEntry = {
  page: DocPage;
  body: string;
  /** The "Last updated" date (YYYY-MM-DD); undefined when git can't give a true one. */
  lastUpdated: string | undefined;
  render(): ReturnType<typeof render>;
};

/** Thrown when a site page's folder does not match its `section` frontmatter. */
export class PageLocationError extends Error {}

type DocsEntry = CollectionEntry<'repoDocs'> | CollectionEntry<'siteDocs'>;

/**
 * Every published docs page, from both collections.
 *
 * @throws {UnknownSectionError} When a site page's section is not in `docsAreas`.
 * @throws {PageLocationError} When a site page sits outside its section's folder.
 * @throws {DuplicatePageError} When two files produce the same page id.
 */
export async function allPages(): Promise<PageEntry[]> {
  const [repoDocs, siteDocs] = await Promise.all([
    getCollection('repoDocs'),
    getCollection('siteDocs'),
  ]);
  for (const entry of siteDocs) assertSection(entry.data.section, sourceFile(entry));
  siteDocs.forEach(assertInSectionFolder);
  const entries: DocsEntry[] = [...repoDocs, ...siteDocs];
  assertUniqueIds(entries.map((entry) => ({ id: entry.id, file: sourceFile(entry) })));
  return entries.map(toPageEntry);
}

function assertInSectionFolder(entry: CollectionEntry<'siteDocs'>): void {
  const [folder, ...rest] = entry.id.split('/');
  if (folder === entry.data.section && rest.length === 1) return;
  throw new PageLocationError(
    `${sourceFile(entry)} declares section "${entry.data.section}", so it must be at src/content/docs/${entry.data.section}/<slug>.mdx.`,
  );
}

function sourceFile(entry: DocsEntry): string {
  return entry.filePath ?? `${entry.collection}:${entry.id}`;
}

function toPageEntry(entry: DocsEntry): PageEntry {
  if (entry.body === undefined) {
    throw new Error(`${sourceFile(entry)} has no body; the glob loader should always set one.`);
  }
  if (entry.filePath === undefined) {
    throw new Error(
      `${sourceFile(entry)} has no file path; the glob loader should always set one.`,
    );
  }
  const { title, description, section, order, sidebarLabel, updated } = entry.data;
  const page: DocPage = {
    id: entry.id,
    area: areaOf(section),
    section,
    title,
    description,
    order,
    ...(sidebarLabel ? { sidebarLabel } : {}),
    ...(entry.collection === 'repoDocs'
      ? { source: 'repo-md', repoFile: repoFileOf(entry.id) }
      : { source: 'site-mdx' }),
  };
  return {
    page,
    body: entry.body,
    lastUpdated: lastUpdated(entry.filePath, updated),
    render: () => render(entry),
  };
}

/** The docs-relative file repoPages published as page `id`. */
function repoFileOf(id: string): string {
  for (const [file, pageId] of repoPages()) if (pageId === id) return file;
  throw new Error(
    `Repo docs page "${id}" has no file in repoPages; content.config.ts loads only those files.`,
  );
}

/** One blog post: its metadata, its source text and a way to render it. */
export type PostEntry = {
  post: BlogPost;
  body: string;
  render(): ReturnType<typeof render>;
};

/** Thrown when a post's `related` frontmatter names a docs page that does not exist. */
export class UnknownRelatedPageError extends Error {}

/** Thrown when a post's `lead` picture is not a file under public/. */
export class MissingLeadImageError extends Error {}

/**
 * Every blog post, newest first. Drafts are left out of production builds and
 * shown in dev.
 *
 * @throws {UnknownRelatedPageError} When a post lists a related page id no docs page has.
 * @throws {MissingLeadImageError} When a post's lead picture is not in public/ (the
 *   build runs from the site directory).
 */
export async function allPosts(): Promise<PostEntry[]> {
  const [entries, pages] = await Promise.all([getCollection('blog'), allPages()]);
  const pageIds = new Set(pages.map(({ page }) => page.id));
  return entries
    .filter((entry) => !(import.meta.env.PROD && entry.data.draft))
    .map((entry) => toPostEntry(entry, pageIds))
    .sort((a, b) => b.post.published.getTime() - a.post.published.getTime());
}

function toPostEntry(entry: CollectionEntry<'blog'>, pageIds: ReadonlySet<string>): PostEntry {
  const file = entry.filePath ?? `blog:${entry.id}`;
  const unknown = entry.data.related.find((id) => !pageIds.has(id));
  if (unknown) {
    throw new UnknownRelatedPageError(
      `${file} lists related page "${unknown}", which is not a docs page. Use an id from /docs/, such as "get-started/introduction".`,
    );
  }
  if (entry.body === undefined) {
    throw new Error(`${file} has no body; the glob loader should always set one.`);
  }
  const { title, description, published, updated, author, tags, related, lead, leadAlt } =
    entry.data;
  if (lead && !existsSync(join('public', lead))) {
    throw new MissingLeadImageError(
      `${file} has lead "${lead}", but public${lead} does not exist. Add the file or fix the path.`,
    );
  }
  const post: BlogPost = {
    slug: entry.id,
    title,
    description,
    published,
    ...(updated ? { updated } : {}),
    author,
    tags,
    related,
    ...(lead && leadAlt ? { lead: { src: lead, alt: leadAlt } } : {}),
  };
  return { post, body: entry.body, render: () => render(entry) };
}
