/** Writes names, codes and aliases onto a topology's features so core's matcher can read them. Pure. */
import type { Topology } from 'topojson-specification';

/** Each feature's name, codes, aliases and parent region, keyed by feature id. */
export type RegionNames = Record<
  string,
  { name: string; codes: string[]; aliases: string[]; parent?: string }
>;

/**
 * A copy of `topology` whose features in `objects[objectKey]` carry `RegionProperties` from
 * `names`. Features with no id are left as they are. Never mutates `topology`.
 */
export function enrich(_topology: Topology, _objectKey: string, _names: RegionNames): Topology {
  throw new Error('not implemented');
}
