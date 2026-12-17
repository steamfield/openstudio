/** The image links in a table's Image columns, and the Publish checks their load results give. Pure. */

import type { TableSpec } from '@opendata-ai/openchart-core';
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
  /** Some distinct links fell outside the shared budget. */
  incomplete?: boolean;
}

/** One Image column's links with how each loaded. */
export interface ImageColumnResult extends ImageColumnLinks {
  /** `statuses[i]` is how `links[i]` loaded. */
  statuses: LinkStatus[];
}

/** All pages can contribute to the image. Charge a URL to the shared budget only once. */
export function imageLinks(spec: TableSpec): ImageColumnLinks[] {
  const checked = new Set<string>();
  return spec.columns
    .filter((column) => cellVisualization(column) === 'image')
    .map(({ key, label }) => {
      const links = new Set<string>();
      let incomplete = false;
      for (const row of spec.data) {
        const link = row[key];
        if (typeof link !== 'string' || !link) continue;
        if (!checked.has(link) && checked.size >= MAX_IMAGE_LINKS) {
          incomplete = true;
          continue;
        }
        checked.add(link);
        links.add(link);
      }
      return {
        column: key,
        heading: label || key,
        links: [...links],
        ...(incomplete ? { incomplete } : {}),
      };
    });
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
  const blocked = result.statuses.filter((status) => status === 'blocked').length;
  return [
    ...(failed > 0
      ? [countSentence(result, failed, result.links.length, 'did not load. Fix the links in Data.')]
      : []),
    ...(blocked > 0
      ? [
          countSentence(
            result,
            blocked,
            result.links.length,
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
  const messages = results.flatMap(columnMessages);
  if (results.some((result) => result.incomplete))
    messages.push(
      `Only the first ${MAX_IMAGE_LINKS} distinct image links were checked. Review the remaining links in Data.`,
    );
  return messages;
}
