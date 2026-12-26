/** Prepares a map for whatever draws it: the mount, an embed or a site's own OpenChart. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { withReaderNames } from './reader-names';
import { withSizeKeyClear } from './size-key';
import { withNamedSymbols } from './symbol-labels';

/**
 * `map` as OpenStudio draws it: regions named by their display names, symbols no column labels
 * named, and the size key clear of the map.
 */
export function drawnMap(map: GeoMapSpec): GeoMapSpec {
  return withSizeKeyClear(withNamedSymbols(withReaderNames(map)));
}
