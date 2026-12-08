/** Docs frontmatter: what a page must declare and which values are rejected. */
import { describe, expect, it } from 'vitest';
import { docSchema, repoDocSchema } from './schema';

const valid = {
  title: 'Local mode',
  description: 'Run OpenStudio against a folder of charts on your machine.',
  section: 'local-mode',
  order: 1,
};

describe('docSchema', () => {
  it('parses a title, description, section and order', () => {
    expect(docSchema.parse(valid)).toEqual(valid);
  });

  it('defaults order to 100', () => {
    const { order: _order, ...withoutOrder } = valid;
    expect(docSchema.parse(withoutOrder).order).toBe(100);
  });

  it('reads an optional updated date', () => {
    expect(docSchema.parse(valid).updated).toBeUndefined();
    expect(docSchema.parse({ ...valid, updated: '2026-12-01' }).updated).toEqual(
      new Date('2026-12-01'),
    );
    expect(docSchema.safeParse({ ...valid, updated: 'last Tuesday' }).success).toBe(false);
  });

  it('rejects a description over 160 characters', () => {
    expect(docSchema.safeParse({ ...valid, description: 'x'.repeat(161) }).success).toBe(false);
  });

  it('rejects a page without a section', () => {
    const { section: _section, ...withoutSection } = valid;
    expect(docSchema.safeParse(withoutSection).success).toBe(false);
  });
});

describe('repoDocSchema', () => {
  it('accepts a slug that replaces the file name', () => {
    expect(repoDocSchema.parse({ ...valid, slug: 'intro' }).slug).toBe('intro');
  });
});
