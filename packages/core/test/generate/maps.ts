/** Plain region maps for attachment and save tests, before an editor has imported identities. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '../../src/geography/types';

export interface RegionMapOptions {
  geo?: GeoMapSpec['geo'];
  key?: string;
  measure?: string;
  scale?: NonNullable<GeoMapSpec['encoding']['color']>['scale'];
  chrome?: GeoMapSpec['chrome'];
}

/** The usual Rate map; callers pin geography, keys or chrome only when their behavior needs it. */
export function regionMapSpec(
  data: readonly DataRow[],
  options: RegionMapOptions = {},
): GeoMapSpec {
  return {
    type: 'map',
    data: structuredClone([...data]),
    geo: structuredClone(options.geo ?? { features: UNATTACHED_TOPOLOGY }),
    encoding: {
      key: { field: options.key ?? REGION_KEY_FIELD, type: 'nominal' },
      color: {
        field: options.measure ?? 'Rate',
        type: 'quantitative',
        ...(options.scale ? { scale: structuredClone(options.scale) } : {}),
      },
    },
    ...(options.chrome ? { chrome: structuredClone(options.chrome) } : {}),
  };
}
