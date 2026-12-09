/**
 * A map's description counting the regions it draws. Shared by the mount, which describes the
 * drawn map to readers, and the render report, which writes the same sentence for agents.
 * Pure.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { groupedCount } from './wording';

/** The start of OpenChart's own description of a map, which carries its region count. */
const REGION_COUNT = /^Map showing \d+ regions/;

/**
 * `altText`, OpenChart's description of `map`, counting the `drawn` regions instead of every
 * region in the boundaries. OpenChart 9.14 counts the US territories albersUsa never draws ("Map
 * showing 56 regions" on a map of 51), while the drawn regions are its layout's features. The rest
 * of the sentence (the data and the color ranges) is kept as written, and an author's own
 * description is never touched. The count groups its digits ("3,142"), as the editor writes counts.
 */
export function drawnMapDescription(map: GeoMapSpec, altText: string, drawn: number): string {
  if (map.a11y?.description?.trim()) return altText;
  return altText.replace(REGION_COUNT, `Map showing ${groupedCount(drawn)} regions`);
}
