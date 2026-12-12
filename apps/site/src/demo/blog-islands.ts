/**
 * Which islands a blog post may hydrate. Node-safe, so tests/build/build-site-pages.test.ts can
 * check the built pages with it: a post with no figure hydrates nothing, and a
 * post with figures hydrates only islands registered as `blog` kind, plus the
 * two landing islands blog figures reuse (the width figure's PublishFrame and
 * AnnotateTry's AnnotateDemo).
 */
import type { DemoEntry } from './registry';

/** The landing islands that blog figures reuse, registered as landing demos. */
export const BLOG_REUSED_ISLANDS: readonly string[] = ['PublishFrame', 'AnnotateDemo'];

/** The MDX tags that put a figure, and so islands, on a post. */
const FIGURE_TAG = /<(?:BlogFigure|AnnotateTry)\b/;

/** True when a post's source places at least one figure. */
export function hasFigures(source: string): boolean {
  return FIGURE_TAG.test(source);
}

/** The island names a post's figures may hydrate, from the registry's `blog` entries and the reused landing islands. */
export function allowedBlogIslands(
  entries: readonly Pick<DemoEntry, 'kind' | 'island'>[],
): string[] {
  return [
    ...entries.filter((entry) => entry.kind === 'blog').map((entry) => entry.island),
    ...BLOG_REUSED_ISLANDS,
  ];
}

/**
 * What is wrong with the islands a built blog post hydrates, one line each.
 * @param file The built page, for the message.
 * @param hydrated The island names on the page, from its `astro-island` elements.
 * @param source The post's MDX or Markdown source.
 * @param entries The demo registry's entries.
 */
export function blogIslandProblems(
  file: string,
  hydrated: readonly string[],
  source: string,
  entries: readonly Pick<DemoEntry, 'kind' | 'island'>[],
): string[] {
  if (!hasFigures(source))
    return hydrated.map((island) => `${file}: hydrates ${island}, but the post has no figure`);
  const allowed = new Set(allowedBlogIslands(entries));
  return hydrated
    .filter((island) => !allowed.has(island))
    .map((island) => `${file}: hydrates ${island}, which is not a blog figure island`);
}
