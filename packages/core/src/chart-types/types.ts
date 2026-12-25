/** Contracts for gallery metadata, column assignments and chart shapes. */

import type { FieldType } from '../document';
import type { LoadedGeography } from '../geography/types';
import type { OperationName } from '../operations/types';
import type { SupportedSpec } from '../spec-kind';

/** The 21 named chart types; every one but `choropleth` and `symbolMap` has a gallery tile. */
export type GalleryTypeId =
  | 'bar'
  | 'stacked-bar'
  | 'grouped-bar'
  | 'split-bars'
  | 'lollipop'
  | 'dot'
  | 'range'
  | 'column'
  | 'stacked-column'
  | 'grouped-column'
  | 'line'
  | 'area'
  | 'stacked-area'
  | 'pie'
  | 'donut'
  | 'election-donut'
  | 'histogram'
  | 'point'
  | 'table'
  | 'choropleth'
  | 'symbolMap';

/** A named section of the gallery. */
export type GalleryGroup =
  | 'Bars'
  | 'Columns'
  | 'Lines and areas'
  | 'Parts of a whole'
  | 'Distribution'
  | 'Correlation'
  | 'Tables and maps';

/** A column picker's purpose in a chart type. */
export type RoleId = 'labels' | 'values' | 'end' | 'groupBy' | 'x' | 'y' | 'size';

/** One picker in Columns; accepts lists field types in assignment preference order. */
export interface RoleDef {
  id: RoleId;
  label: string;
  accepts: readonly FieldType[];
  min: number;
  max: number;
  /** Two or more columns become one Columns stack step; false until phase 3. */
  stacks: boolean;
}

/** Columns assigned to each role, in order; absent or empty roles are unassigned. */
export type ColumnAssignment = Partial<Record<RoleId, string[]>>;

/** Assignable columns in data order, with counts by field type. */
export interface ColumnProfile {
  columns: readonly { field: string; type: FieldType }[];
  numbers: number;
  texts: number;
  dates: number;
}

/** The spec facts used by the derivation decision table. */
export interface ChartShape {
  kind: 'chart' | 'table' | 'map';
  mark: string | null;
  orientation: 'horizontal' | 'vertical' | 'other';
  series: boolean;
  stacked: boolean;
  /** Bars that share one baseline and the full band, which no gallery type draws. */
  overlaid: boolean;
  facet: 'column' | 'facet' | 'row' | null;
  /** An arc has no sweep limits or spans a full circle. */
  fullSweep: boolean;
  /** An arc spans a half circle. */
  halfSweep: boolean;
  /** An arc has an innerRadius above zero. */
  hole: boolean;
  /** A point mark has a nominal or ordinal positional axis. */
  categoryAxis: boolean;
}

/** A Refine section that can contain a chart type's operations. */
export type RefineSection =
  | 'axes'
  | 'colors'
  | 'labels'
  | 'bars'
  | 'lines'
  | 'areas'
  | 'slices'
  | 'points'
  | 'sorting'
  | 'legend'
  | 'geography'
  | 'match'
  | 'color'
  | 'symbols'
  | 'readers';

/**
 * What a build may need beyond the spec and the assigned columns. Only map types read it; every
 * other type ignores it, and callers that build no map leave it out.
 */
export interface BuildContext {
  /**
   * The boundaries a map type is built on, already loaded. Its `id` is the chosen bundled set,
   * and undefined for an uploaded one.
   */
  geography?: LoadedGeography;
  /**
   * The latitude and longitude columns a symbol map is placed by, when the author chose them;
   * without them the build finds them by name.
   */
  coordinates?: { latitude: string; longitude: string };
}

/** The behavior each chart family's module implements. */
export interface ChartTypeBehavior {
  /** The reason a profile cannot make this type, or undefined when it fits. */
  fits(profile: ColumnProfile): string | undefined;
  /**
   * Builds this type using the spec's data and settings, the assigned columns and, for a map
   * type, the loaded geography in `context`.
   * @throws {CompositionError} When the assignment cannot build this type.
   */
  build(spec: SupportedSpec, assignment: ColumnAssignment, context?: BuildContext): SupportedSpec;
}

/** A gallery type's static metadata, readable by family modules; none of this is saved. */
export interface ChartTypeMetadata {
  id: GalleryTypeId;
  name: string;
  plural: string;
  group: GalleryGroup;
  roles: readonly RoleDef[];
  /** Encoding channel written by each role and read back for assignments. */
  channels: Partial<Record<RoleId, 'x' | 'y' | 'x2' | 'color' | 'theta' | 'size' | 'column'>>;
  smallMultiples: boolean;
  /** Refine membership; order comes from SECTION_ORDER in core/refine/controls.ts. */
  refine: readonly { section: RefineSection; operations: readonly OperationName[] }[];
}

/** Static metadata joined with a family's behavior. */
export interface ChartTypeDef extends ChartTypeMetadata, ChartTypeBehavior {}
