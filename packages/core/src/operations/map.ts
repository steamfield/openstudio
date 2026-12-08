/**
 * Operations that change a map's geography, how its places match regions, and its color scale
 * (RFC 08): `map.setGeography`, `map.setMatchColumns`, `map.assignRegion`, `map.ignorePlace` and
 * `map.setColorScale`. The registry imports this list; add an operation here and nowhere else.
 */
import type { AnyOperationDef } from './types';

/** Every operation in this area, in the order the registry lists them. */
export const mapOperations = [] as const satisfies readonly AnyOperationDef[];
