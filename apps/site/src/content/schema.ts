/**
 * Frontmatter schemas for docs pages. Site MDX pages and the repository's
 * docs/*.md share one shape; repo docs may also set `slug`, since their file
 * names are fixed by the repository.
 */
import { z } from 'astro/zod';
/** Frontmatter for a site page under src/content/docs/. */
export const docSchema = z.object({
  title: z.string().trim().min(1),
  /** Meta description, docs-home text and the llms.txt summary. */
  description: z.string().trim().min(1).max(160),
  /**
   * The sidebar section, which also decides the area. collection.ts and
   * repo-docs.ts check it against `docsAreas` with `assertSection`, so an unknown
   * section fails with one error, naming the file, wherever the page comes from.
   */
  section: z.string().trim().min(1),
  /** Position inside the section; ties sort by title. */
  order: z.number().default(100),
  /** Shorter label for the sidebar and pager. */
  sidebarLabel: z.string().trim().min(1).optional(),
  /** When the page last changed; wins over the git date shown as "Last updated". */
  updated: z.coerce.date().optional(),
});

/** Frontmatter for a published docs/*.md file: `slug` replaces the file name in the URL. */
export const repoDocSchema = docSchema.extend({
  slug: z
    .string()
    .regex(/^[a-z0-9-]+$/, 'slug must be lowercase letters, digits and hyphens')
    .optional(),
});

/** Parsed frontmatter of a site page. */
export type DocData = z.infer<typeof docSchema>;
