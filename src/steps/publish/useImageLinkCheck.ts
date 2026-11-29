/** Loads a table's image links through an injected loader and returns the Publish checks. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { LinkStatus } from './image-links';

/** Loads one link and reports how it loaded. */
export type LoadImageLink = (url: string) => Promise<LinkStatus>;

/**
 * `ok` when `fetch(url, { mode: 'cors' })` succeeds within 5 s (the way the PNG export fetches
 * it), else `blocked` when the link loads as an `<img>` within 5 s, else `failed`.
 */
export function loadForExport(_url: string): Promise<LinkStatus> {
  throw new Error('not implemented');
}

/**
 * The image-link warning messages for `spec`, empty while loading and when every link loads.
 * Reruns when the spec's image links change, not on every render.
 */
export function useImageLinkCheck(
  _spec: TableSpec,
  _load: LoadImageLink = loadForExport,
): string[] {
  throw new Error('not implemented');
}
