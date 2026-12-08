/**
 * What in a table stops or weakens a map (RFC 08 "Data checks"): one pure list of issues, each with
 * its sentence and the fixes the interface turns into buttons. The gallery tile, the geography
 * picker, the Chart type tab and Refine's Match section all read this list, so they never disagree.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { FieldType } from '../document';
import type { BundledGeographyId, FeatureIndex, GeographyMatch } from './types';

/** One code per row of the RFC's "Data checks" table. */
export type MapDataIssueCode =
  | 'too-few-columns'
  | 'no-place-column'
  | 'other-geography'
  | 'places-in-headers'
  | 'several-rows-per-place'
  | 'county-needs-state'
  | 'value-is-text'
  | 'no-value-column'
  | 'no-coordinates'
  | 'coordinates-out-of-range'
  | 'coordinates-swapped'
  | 'partly-matched'
  | 'midpoint-outside-data';

/** Every column of the table, in the table's order, with the type it is read as. */
export type FieldTypes = Readonly<Record<string, FieldType>>;

/**
 * One way to resolve an issue, which the interface turns into a button. `geography` names the set
 * a `change-geography` fix moves to; `column` names the column the fix acts on. `keep-one-value`
 * filters `column` to one value; `combine-rows` adds a summary step over `column` with `summary`
 * (Sum or Average); `use-median` sets the diverging midpoint to the measure's median.
 */
export interface MapDataFix {
  kind:
    | 'go-to-data'
    | 'choose-columns'
    | 'change-geography'
    | 'keep-one-value'
    | 'combine-rows'
    | 'swap-coordinates'
    | 'open-match-report'
    | 'use-median';
  geography?: BundledGeographyId;
  column?: string;
  summary?: 'sum' | 'mean';
}

/** One thing in the table that stops a map (`blocks`) or weakens it (`warns`). */
export interface MapDataIssue {
  code: MapDataIssueCode;
  severity: 'blocks' | 'warns';
  /** The RFC's sentence with the set, column and counts filled in. */
  message: string;
  /** The columns the issue concerns, in table order. */
  columns: string[];
  /** The fixes, recommended first. */
  fixes: MapDataFix[];
}

/** What `mapDataChecks` reads. */
export interface MapDataCheckInput {
  rows: readonly DataRow[];
  fields: FieldTypes;
  kind: 'choropleth' | 'symbolMap';
  /** The chosen set; absent before the pick, when only the shape checks run. */
  geography?: { name: string; index: FeatureIndex; keyParts: 1 | 2 };
  match?: GeographyMatch;
  /** The other bundled sets' names, for `other-geography`. */
  others?: { id: BundledGeographyId; name: string; index: FeatureIndex }[];
  /** The map's value column once chosen, for `value-is-text` and `midpoint-outside-data`. */
  measure?: string;
  /** The diverging midpoint, for `midpoint-outside-data`; that check runs only when it is set. */
  midpoint?: number;
}

/**
 * Every issue the table has for a map of `kind`, in the order the table shows them; `[]` when there
 * are none. Never throws: a match naming a missing column or rows with every place empty are
 * reported as issues.
 */
export function mapDataChecks(_input: MapDataCheckInput): MapDataIssue[] {
  throw new Error('not implemented: mapDataChecks');
}
