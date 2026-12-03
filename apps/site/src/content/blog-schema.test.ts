/** Blog frontmatter: what a post must declare and which values are rejected. */
import { describe, expect, it } from 'vitest';
import { blogSchema } from './blog-schema';

const valid = {
  title: 'Running OpenStudio on a newsroom server',
  description: 'How a graphics desk hosts the editor and keeps its charts in one folder.',
  published: '2026-11-20',
  author: 'OpenStudio',
  tags: ['self-hosting', 'newsrooms'],
  related: ['running/self-hosting', 'get-started/introduction'],
};

const messages = (input: unknown) =>
  blogSchema.safeParse(input).error?.issues.map((issue) => issue.message) ?? [];

describe('blogSchema', () => {
  it('parses a post, reading dates and defaulting draft to false', () => {
    const post = blogSchema.parse(valid);
    expect(post.published).toEqual(new Date('2026-11-20'));
    expect(post.draft).toBe(false);
    expect(post.tags).toEqual(['self-hosting', 'newsrooms']);
  });

  it('accepts an updated date on the published date', () => {
    const post = blogSchema.parse({ ...valid, updated: '2026-11-20' });
    expect(post.updated).toEqual(post.published);
  });

  it('accepts a lead picture with its alt text', () => {
    const post = blogSchema.parse({
      ...valid,
      lead: '/blog/launch.svg',
      leadAlt: 'A bar chart being restyled in the editor',
    });
    expect(post.lead).toBe('/blog/launch.svg');
    expect(post.leadAlt).toBe('A bar chart being restyled in the editor');
  });

  it('rejects a lead without leadAlt, naming leadAlt', () => {
    const result = blogSchema.safeParse({ ...valid, lead: '/blog/launch.png' });
    expect(result.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([
      [['leadAlt'], 'lead and leadAlt go together: give both or neither'],
    ]);
  });

  it('rejects a lead outside /blog/', () => {
    expect(messages({ ...valid, lead: '/images/launch.svg', leadAlt: 'A chart' })).toEqual([
      'lead is a picture under public/blog/, "/blog/<name>.svg"',
    ]);
  });

  it('rejects an updated date before published', () => {
    expect(messages({ ...valid, updated: '2026-11-19' })).toEqual([
      'updated must not be before published',
    ]);
  });

  it.each([
    ['a title over 70 characters', { title: 'x'.repeat(71) }],
    ['a description over 160 characters', { description: 'x'.repeat(161) }],
    ['no tags', { tags: [] }],
    ['five tags', { tags: ['releases', 'newsrooms', 'agents', 'self-hosting', 'releases'] }],
    ['no related pages', { related: [] }],
    ['five related pages', { related: ['a/b', 'a/c', 'a/d', 'a/e', 'a/f'] }],
    ['a related id that is not a page id', { related: ['/docs/running/self-hosting/'] }],
    ['an empty author', { author: ' ' }],
  ])('rejects %s', (_case, change) => {
    expect(blogSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });

  it('rejects an unknown tag and lists the valid ids', () => {
    const [message = ''] = messages({ ...valid, tags: ['newsrooms', 'weather'] });
    expect(message).toContain('tags must come from blogTags');
    expect(message).toContain('releases, newsrooms, agents, self-hosting');
  });

  it('rejects a post without a published date', () => {
    const { published: _published, ...undated } = valid;
    expect(blogSchema.safeParse(undated).success).toBe(false);
  });
});
