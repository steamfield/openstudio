/**
 * The shapes a map's geography takes (RFC 08): which boundaries a project names and how its places
 * match them, the loaded boundaries ready to draw, and the matcher's lookup and report. Types and
 * constants only.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';

/** The ids of the boundary sets Studio bundles, in the order the picker lists them. */
export const BUNDLED_GEOGRAPHY_IDS = [
  'world-countries',
  'us-states',
  'us-counties',
  'europe-countries',
] as const;

/** One bundled boundary set's id. */
export type BundledGeographyId = (typeof BUNDLED_GEOGRAPHY_IDS)[number];

/** Each bundled set's display name, as the picker, labels and refusals write it. */
export const BUNDLED_GEOGRAPHY_NAMES: Record<BundledGeographyId, string> = {
  'world-countries': 'World countries',
  'us-states': 'US states',
  'us-counties': 'US counties',
  'europe-countries': 'Europe countries',
};

/** The prepared column that holds each row's matched feature id, or null when it matched nothing. */
export const REGION_KEY_FIELD = 'Region id';

/** Stands in for bundled boundaries in a saved project. It validates and compiles; an empty topology does not. */
export const UNATTACHED_TOPOLOGY = {
  type: 'Topology',
  objects: {
    unattached: {
      type: 'GeometryCollection',
      geometries: [{ type: 'Polygon', id: '-', arcs: [[0]] }],
    },
  },
  arcs: [
    [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 0],
    ],
  ],
} as const;

/** How a map's rows find their regions: the place columns, per-place assignments and ignored places. */
export interface GeographyMatch {
  columns: string[];
  assign?: Record<string, string>;
  ignore?: string[];
}

/** What `project.geography` holds: where the boundaries come from and how rows match them. */
export interface GeographyRef {
  source: { kind: 'bundled'; id: BundledGeographyId } | { kind: 'embedded'; name?: string };
  match?: GeographyMatch;
}

/** What enrich writes on every feature's properties, and what an upload's picked property becomes. */
export interface RegionProperties {
  name: string;
  codes: string[];
  aliases: string[];
  /** The id of the feature this one sits inside, such as a county's state. */
  parent?: string;
  /** Every name, code and alias the parent answers to, so a row's second place cell can name it. */
  parentTerms?: string[];
  /**
   * The name an author reads for this region where `name` alone could be two regions, such as
   * "Baltimore County" beside "Baltimore city". Absent when `name` already tells it apart.
   */
  displayName?: string;
}

/** A geography ready to draw: OpenChart's geo settings with enriched features. */
export interface LoadedGeography {
  id?: BundledGeographyId;
  name: string;
  geo: GeoMapSpec['geo'];
  keyParts: 1 | 2;
}

/** Returns a bundled geography that has already loaded, or undefined while it has not. */
export type GeographyLookup = (id: BundledGeographyId) => LoadedGeography | undefined;

/** A geography's features arranged for matching, built by `featureIndex` and read by the matcher. */
export interface FeatureIndex {
  /** Every feature that has an id, in topology order, with the name the report shows for it. */
  readonly features: readonly { id: string; name: string }[];
  /**
   * The ids of the features whose name, code or alias equals `place` after normalizing, in
   * topology order. With `parent`, only features whose `parent` or one of whose `parentTerms`
   * matches it the same way. Empty
   * when nothing matches.
   */
  lookup(place: string, parent?: string): readonly string[];
  /**
   * Every feature with its name and aliases as `lookup` compares them, in topology order: `name`
   * is its own name (`''` when it has none) and `names` that name with every alias. With `parent`,
   * only the features `lookup` would accept under that parent.
   */
  named(parent?: string): readonly { id: string; name: string; names: readonly string[] }[];
  /** The codes `lookup` finds feature `id` by, as written ("53", "WA"); empty for an unknown id. */
  codes(id: string): readonly string[];
}

/** What matching a map's rows found: matched, unmatched, ambiguous, duplicate and ignored places. */
export interface MatchReport {
  regions: number;
  matched: { place: string; featureId: string; rows: number }[];
  /**
   * Places no region matched. Only `withNearMatches` adds `near`: up to two regions whose name is
   * a likely typo or variant of the place, best first, left out when there are none. `taken` lists
   * those of them another row already matched, left out when there are none.
   */
  unmatched: { place: string; rows: number; near?: string[]; taken?: string[] }[];
  ambiguous: { place: string; candidates: string[] }[];
  duplicates: { featureId: string; name: string; rows: number }[];
  ignored: string[];
}
