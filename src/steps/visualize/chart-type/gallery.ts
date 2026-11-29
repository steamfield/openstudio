/** The Chart type gallery's groups, field requirements and thumbnails. */
import type { DesignQuestion } from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import { compositionOf, markOf } from '../../../core/chart-type';
import {
  type Composition,
  compositionNames,
  encodingRows,
  visibleFields,
} from '../../../core/composition';
import { fieldType } from '../../../core/document';
import { chartOf, mapOf, type SupportedSpec } from '../../../core/spec-kind';
import type { ThumbnailKind } from '../../../shared/ChartThumbnail';
import type { SelectOption } from '../../../ui';

/** A titled row of the gallery. */
export interface CompositionGroup {
  /** The group's name, which also names its `role="group"`. */
  name: string;
  /** The compositions in the group, in tile order. */
  kinds: readonly Composition[];
}

/**
 * "Bars and columns" (bar, lollipop, range), "Lines and areas" (line, area),
 * "Distribution" (histogram), "Correlation" (point), "Tables and maps" (table).
 * Each composition is in exactly one group.
 */
export const COMPOSITION_GROUPS: readonly CompositionGroup[] = [
  { name: 'Bars and columns', kinds: ['bar', 'lollipop', 'range'] },
  { name: 'Lines and areas', kinds: ['line', 'area'] },
  { name: 'Distribution', kinds: ['histogram'] },
  { name: 'Correlation', kinds: ['point'] },
  { name: 'Tables and maps', kinds: ['table'] },
];

/** The gallery tile names. */
export { TILE_NAMES } from '../../../core/chart-type';

/**
 * comparison "Comparison", change "Change over time", distribution
 * "Distribution", composition "Parts of a whole", geography "Geography",
 * relationships "Relationship", in that order.
 */
export const QUESTION_OPTIONS: readonly SelectOption<DesignQuestion>[] = [
  { value: 'comparison', label: 'Comparison' },
  { value: 'change', label: 'Change over time' },
  { value: 'distribution', label: 'Distribution' },
  { value: 'composition', label: 'Parts of a whole' },
  { value: 'geography', label: 'Geography' },
  { value: 'relationships', label: 'Relationship' },
];

/** The roles each question needs. */
export const REQUIRED_ROLES: Readonly<
  Record<DesignQuestion, readonly (keyof RecommendationRoles)[]>
> = {
  comparison: ['category', 'measure'],
  change: ['time', 'measure', 'series'],
  distribution: ['measure'],
  composition: ['category', 'measure'],
  geography: ['category', 'measure'],
  relationships: ['measure', 'secondMeasure'],
};

/** category "Categories", measure "Measure", time "Date", series "Series (optional)", secondMeasure "Second measure". */
export const ROLE_LABELS: Readonly<Record<keyof RecommendationRoles, string>> = {
  category: 'Categories',
  measure: 'Measure',
  time: 'Date',
  series: 'Series (optional)',
  secondMeasure: 'Second measure',
};

/** The composition a spec is drawn as; moved to the core, re-exported for the gallery's callers. */
export { compositionOf };

/** How many numeric, text and date columns a spec shows. */
interface ColumnCounts {
  numbers: number;
  texts: number;
  dates: number;
}

/** Counts `spec`'s visible columns by `fieldType`, running its transforms once. */
function columnCounts(spec: SupportedSpec): ColumnCounts {
  const rows = encodingRows(spec);
  const types = visibleFields({ ...spec, data: rows }).map((field) =>
    fieldType(rows, field, spec.fields),
  );
  const count = (type: string) => types.filter((item) => item === type).length;
  return { numbers: count('number'), texts: count('text'), dates: count('date') };
}

/**
 * Why `spec`'s visible columns cannot make a `kind` chart, or undefined when they
 * can. Counts n numeric, t text and d date visible columns by `fieldType` over
 * `encodingRows(spec)`. Table always fits. Any other kind with n = 0 gives "Needs one numeric column". Then: point needs n >= 2 ("Needs
 * two numeric columns"); range needs n >= 2 and t >= 1 ("Needs two numeric
 * columns and a category column"); bar needs t + d >= 1 ("Needs a category or
 * date column") and lollipop t >= 1 ("Needs a category column").
 */
export function compositionFit(kind: Composition, spec: SupportedSpec): string | undefined {
  return fitOf(kind, columnCounts(spec));
}

/** {@link compositionFit} for every composition, counting the columns once. */
export function compositionFits(spec: SupportedSpec): Record<Composition, string | undefined> {
  const counts = columnCounts(spec);
  const kinds = Object.keys(compositionNames) as Composition[];
  return Object.fromEntries(kinds.map((kind) => [kind, fitOf(kind, counts)])) as Record<
    Composition,
    string | undefined
  >;
}

/** The rule of {@link compositionFit} over counted columns. */
function fitOf(kind: Composition, { numbers, texts, dates }: ColumnCounts): string | undefined {
  if (kind === 'table') return undefined;
  if (numbers === 0) return 'Needs one numeric column';
  if (kind === 'point' && numbers < 2) return 'Needs two numeric columns';
  if (kind === 'range' && (numbers < 2 || texts === 0))
    return 'Needs two numeric columns and a category column';
  if (kind === 'bar' && texts + dates === 0) return 'Needs a category or date column';
  if (kind === 'lollipop' && texts === 0) return 'Needs a category column';
  return undefined;
}

/** Builds the composition for a newly selected tile. */
export { pickedSpec } from '../../../core/chart-type';
/** The roles the fields block starts from. */
export { defaultRoles } from '../../../core/composition';

/** The thumbnail for `spec`'s tile: `map` for a map, `arc` for an arc chart, else its composition, else bar. */
export function thumbnailKind(spec: SupportedSpec): ThumbnailKind {
  if (mapOf(spec)) return 'map';
  const chart = chartOf(spec);
  if (chart && markOf(chart) === 'arc') return 'arc';
  return compositionOf(spec) ?? 'bar';
}

/** The spec for a suggestion, with the current document settings. */
export { suggestionSpec } from '../../../core/chart-type';
