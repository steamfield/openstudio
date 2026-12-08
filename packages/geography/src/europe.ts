/**
 * Europe countries cut from world-atlas's `countries-50m.json`: the UN geoscheme's Europe plus
 * Cyprus, Turkey, Georgia, Armenia, Azerbaijan and Kosovo, with overseas parts trimmed and an
 * object to fit the frame to that leaves out Russia. Pure; `load.ts` reads the atlas and calls it.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { Topology } from 'topojson-specification';
import type { RegionNames } from './enrich';

/**
 * Europe's geo settings, ready to draw: `conicEqualArea`, `objectKey` on the European countries
 * enriched from `names`, and `fitObjectKey` on an object of the same countries without Russia.
 * Never mutates `world`.
 * @throws {TypeError} When `world` has no `countries` GeometryCollection.
 */
export function europeGeo(_world: Topology, _names: RegionNames): GeoMapSpec['geo'] {
  throw new Error('not implemented: europeGeo');
}
