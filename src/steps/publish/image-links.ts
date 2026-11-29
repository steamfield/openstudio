/** The image links in a table's Image columns, and the Publish checks their load results give. Pure. */

import type { ColumnConfig, TableSpec } from '@opendata-ai/openchart-core';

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

/** Whether the engine draws `column` as an image: the other graphic kinds win over `image`. */
function isShownAsImage(column: ColumnConfig): boolean {
  return !!column.image && !column.sparkline && !column.bar && !column.delta && !column.heatmap;
}

/** The distinct non-empty text values of `column`, in row order, at most `limit` of them. */
function distinctLinks(spec: TableSpec, column: ColumnConfig, limit: number): string[] {
  const links = new Set<string>();
  for (const row of spec.data) {
    if (links.size >= limit) break;
    const value = row[column.key];
    if (typeof value === 'string' && value !== '') links.add(value);
  }
  return [...links];
}

/**
 * The distinct links of every column shown as Image, in column order, at most
 * {@link MAX_IMAGE_LINKS} across the table. Columns shown any other way are left out.
 */
export function imageLinks(spec: TableSpec): ImageColumnLinks[] {
  const columns: ImageColumnLinks[] = [];
  let remaining = MAX_IMAGE_LINKS;
  for (const column of spec.columns) {
    if (!isShownAsImage(column)) continue;
    const links = distinctLinks(spec, column, remaining);
    remaining -= links.length;
    columns.push({ column: column.key, heading: column.label || column.key, links });
  }
  return columns;
}

/** "N of M images in the <heading> column <what happens>." for `count` of a column's links. */
function countSentence(result: ImageColumnResult, count: number, whatHappens: string): string {
  return `${count} of ${result.links.length} images in the ${result.heading} column ${whatHappens}`;
}

/** The warnings for one column: the links that did not load, then the links the export cannot fetch. */
function columnMessages(result: ImageColumnResult): string[] {
  const failed = result.statuses.filter((status) => status === 'failed').length;
  const blocked = result.statuses.filter((status) => status === 'blocked').length;
  return [
    ...(failed > 0 ? [countSentence(result, failed, 'did not load. Fix the links in Data.')] : []),
    ...(blocked > 0
      ? [
          countSentence(
            result,
            blocked,
            'will be placeholders in the PNG export, because their site does not allow it. The published table still shows them.',
          ),
        ]
      : []),
  ];
}

/**
 * The warning checks for `results`, per column in order: the links that did not load ("1 of 8
 * images in the Logo column did not load. Fix the links in Data."), then the links the PNG export
 * cannot fetch ("2 of 8 images in the Logo column will be placeholders in the PNG export, because
 * their site does not allow it. The published table still shows them."). Each only when it applies.
 */
export function imageCheckMessages(results: readonly ImageColumnResult[]): string[] {
  return results.flatMap(columnMessages);
}
