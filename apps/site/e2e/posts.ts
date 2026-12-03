/**
 * The blog posts a production build publishes, read from `src/content/blog` the way
 * `tests/build.test.ts` does: every post not marked `draft: true`. Specs derive their
 * post and tag pages from it, so they follow whatever the author has approved and
 * still run when nothing is published yet.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BLOG_DIR = fileURLToPath(new URL('../src/content/blog/', import.meta.url));

/** A published post's slug and tags. */
export type PublishedPost = { slug: string; tags: string[] };

/** The frontmatter block of a post file, between its first two `---` lines. */
function frontmatter(source: string): string {
  return source.split(/^---$/m)[1] ?? '';
}

/** Tags from a `tags: [a, b]` line. */
function tagsIn(block: string): string[] {
  const list = /^tags:\s*\[([^\]]*)\]\s*$/m.exec(block)?.[1] ?? '';
  return list
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** Published posts, sorted by slug. */
export function publishedPosts(): PublishedPost[] {
  return readdirSync(BLOG_DIR)
    .filter((file) => /\.mdx?$/.test(file))
    .map((file) => ({ file, block: frontmatter(readFileSync(BLOG_DIR + file, 'utf8')) }))
    .filter(({ block }) => !/^draft:\s*true\s*$/m.test(block))
    .map(({ file, block }) => ({ slug: file.replace(/\.mdx?$/, ''), tags: tagsIn(block) }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

/** The first published post's page and its first tag's page, or undefined when none is published. */
export function samplePostPages(): { post?: string; tag?: string } {
  const [first] = publishedPosts();
  return {
    post: first && `/blog/${first.slug}/`,
    tag: first?.tags[0] && `/blog/tags/${first.tags[0]}/`,
  };
}
