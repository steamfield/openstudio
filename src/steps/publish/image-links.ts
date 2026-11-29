/** The image links in a table's Image columns, and the Publish checks their load results give. Pure. */

import type { TableSpec } from '@opendata-ai/openchart-core';

/** The most distinct links checked per table. */
export const MAX_IMAGE_LINKS = 200;

/**
 * How one link loaded: `ok` through the export's CORS fetch, `blocked` when that fetch failed but
 * the link loads as an image, `failed` when it loads neither way.
 */
export type LinkStatus = 'ok' | 'blocked' | 'failed';

/** The distinct links of one column shown as Image. */
export interface ImageColumnLinks {
  /** The column's field. */
  column: string;
  /** The column's heading, its label or key. */
  heading: string;
  /** Distinct present links, in row order. */
  links: string[];
}

/** One Image column's links with how each loaded. */
export interface ImageColumnResult extends ImageColumnLinks {
  /** `statuses[i]` is how `links[i]` loaded. */
  statuses: LinkStatus[];
}

/**
 * The distinct links of every column shown as Image, in column order, at most
 * {@link MAX_IMAGE_LINKS} across the table. Columns shown any other way are left out.
 */
export function imageLinks(_spec: TableSpec): ImageColumnLinks[] {
  throw new Error('not implemented');
}

/**
 * The warning checks for `results`, per column in order: the links that did not load ("1 of 8
 * images in the Logo column did not load. Fix the links in Data."), then the links the PNG export
 * cannot fetch ("2 of 8 images in the Logo column will be placeholders in the PNG export, because
 * their site does not allow it. The published table still shows them."). Each only when it applies.
 */
export function imageCheckMessages(_results: readonly ImageColumnResult[]): string[] {
  throw new Error('not implemented');
}
