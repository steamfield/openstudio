/**
 * US counties from us-atlas's `counties-10m.json`. Names come from the atlas's own
 * `properties.name`; each county's parent is its state, from the first two digits of its FIPS
 * code. Pure; `load.ts` reads the atlas and calls it.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { Topology } from 'topojson-specification';
import type { RegionNames } from './enrich';

/**
 * A names row per county in `atlas`'s `counties` object, keyed by five-digit FIPS: the atlas's
 * name, the FIPS in `codes`, `parent` the state's FIPS, and `parentTerms` that state's name, codes
 * and aliases from `states`.
 * @throws {TypeError} When `atlas` has no `counties` GeometryCollection.
 */
export function countyNames(_atlas: Topology, _states: RegionNames): RegionNames {
  throw new Error('not implemented: countyNames');
}

/**
 * The counties' geo settings, ready to draw: `albersUsa` with no inset, `objectKey` on the counties
 * enriched with `countyNames(atlas, states)`, and the atlas's states as a detail layer.
 * Never mutates `atlas`.
 * @throws {TypeError} When `atlas` has no `counties` or `states` GeometryCollection.
 */
export function countiesGeo(_atlas: Topology, _states: RegionNames): GeoMapSpec['geo'] {
  throw new Error('not implemented: countiesGeo');
}
