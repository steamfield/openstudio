/** The image links in a table's Image columns, and the Publish checks their load results give. Pure. */

import type { ColumnConfig, TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import { cellVisualization } from './cell-fit';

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
  /** Distinct present links of every row, in row order. */
  links: string[];
  /** The links of `links` that sit in rows the PNG export draws: the first page, in the spec's sort. */
  exportLinks: string[];
}

/** One Image column's links with how each loaded. */
export interface ImageColumnResult extends ImageColumnLinks {
  /** `statuses[i]` is how `links[i]` loaded. */
  statuses: LinkStatus[];
}

/** Any compile size; only which rows the table draws on its first page matters here. */
const EXPORT_COMPILE_SIZE = { width: 800, height: 600 };

/**
 * The data rows the PNG export draws: the first page of `spec`, in its sort. A spec the engine
 * refuses to compile cannot export at all, and Publish reports that elsewhere, so every row stands
 * in for the page rather than throwing from a render.
 */
function exportRows(spec: TableSpec): Record<string, unknown>[] {
  try {
    return compileTable(spec, { ...EXPORT_COMPILE_SIZE, onWarn: () => {} }).rows.map(
      (row) => row.data,
    );
  } catch {
    return spec.data;
  }
}

/** The distinct non-empty text values of `column` in `rows`, in row order, at most `limit` of them. */
function distinctLinks(
  rows: readonly Record<string, unknown>[],
  column: ColumnConfig,
  limit: number,
): string[] {
  const links = new Set<string>();
  for (const row of rows) {
    if (links.size >= limit) break;
    const value = row[column.key];
    if (typeof value === 'string' && value !== '') links.add(value);
  }
  return [...links];
}

/**
 * The distinct links of every column shown as Image, in column order, at most
 * {@link MAX_IMAGE_LINKS} across the table, each with the part of them the PNG export draws.
 * The links the export draws are taken first, so the cap never leaves them unchecked. Columns
 * shown any other way are left out.
 */
export function imageLinks(spec: TableSpec): ImageColumnLinks[] {
  const columns: ImageColumnLinks[] = [];
  const imageColumns = spec.columns.filter((column) => cellVisualization(column) === 'image');
  if (imageColumns.length === 0) return [];
  const drawn = exportRows(spec);
  let remaining = MAX_IMAGE_LINKS;
  for (const column of imageColumns) {
    const drawnLinks = new Set(distinctLinks(drawn, column, remaining));
    const chosen = new Set(drawnLinks);
    const all = distinctLinks(spec.data, column, Infinity);
    for (const link of all) {
      if (chosen.size >= remaining) break;
      chosen.add(link);
    }
    const links = all.filter((link) => chosen.has(link));
    remaining -= links.length;
    columns.push({
      column: column.key,
      heading: column.label || column.key,
      links,
      exportLinks: links.filter((link) => drawnLinks.has(link)),
    });
  }
  return columns;
}

/** "N of M images in the <heading> column <what happens>." for `count` of a column's links. */
function countSentence(
  result: ImageColumnResult,
  count: number,
  total: number,
  whatHappens: string,
): string {
  return `${count} of ${total} images in the ${result.heading} column ${whatHappens}`;
}

/** The warnings for one column: the links that did not load, then the drawn links the export cannot fetch. */
function columnMessages(result: ImageColumnResult): string[] {
  const failed = result.statuses.filter((status) => status === 'failed').length;
  const drawn = new Set(result.exportLinks);
  const blocked = result.links.filter(
    (link, index) => result.statuses[index] === 'blocked' && drawn.has(link),
  ).length;
  return [
    ...(failed > 0
      ? [countSentence(result, failed, result.links.length, 'did not load. Fix the links in Data.')]
      : []),
    ...(blocked > 0
      ? [
          countSentence(
            result,
            blocked,
            result.exportLinks.length,
            'will be placeholders in the PNG export, because their site does not allow it. The published table still shows them.',
          ),
        ]
      : []),
  ];
}

/**
 * The warning checks for `results`, per column in order: the links that did not load ("1 of 8
 * images in the Logo column did not load. Fix the links in Data."), then the links the PNG export
 * cannot fetch, among the links the export draws ("2 of 8 images in the Logo column will be placeholders in the PNG export, because
 * their site does not allow it. The published table still shows them."). Each only when it applies.
 */
export function imageCheckMessages(results: readonly ImageColumnResult[]): string[] {
  return results.flatMap(columnMessages);
}
