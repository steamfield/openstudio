/**
 * Where a relative link in one of the repository's published docs points once it
 * leaves the repository: the site page for a published doc, else the file on
 * GitHub. Pure, so the HTML pipeline (repo-markdown.ts) and the Markdown exports
 * (docs.ts) resolve links the same way.
 */
import { posix } from 'node:path';
import { site } from '../config';

const REPO_BLOB = `${site.repo}/blob/main`;
const DOCS_FOLDER = 'docs';

/** True for a link written relative to the current file, such as `tables.md#sort`. */
export function isRelativeLink(href: string): boolean {
  return href !== '' && !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(href);
}

/**
 * Where a relative link in a published repo doc should point on the site. The
 * link resolves against the folder of `fromFile`, the linking file's path
 * relative to docs/. The target is the page URL when it is a published page,
 * else the file on GitHub. Links that climb above the repository root are
 * returned unchanged.
 */
export function rewriteRepoLink(
  href: string,
  pages: ReadonlyMap<string, string>,
  fromFile: string,
): string {
  const hashAt = href.indexOf('#');
  const path = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : href.slice(hashAt);
  const repoPath = posix.normalize(posix.join(DOCS_FOLDER, posix.dirname(fromFile), path));
  if (repoPath.startsWith('..')) return href;
  const docsPath = posix.relative(DOCS_FOLDER, repoPath);
  const pageId = pages.get(docsPath);
  if (pageId) return `/docs/${pageId}/${hash}`;
  return `${REPO_BLOB}/${repoPath}${hash}`;
}
