import type { CompositionRecommendation, DesignQuestion } from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import type { Composition, CompositionRoles } from '../../../composition';
import type { SupportedSpec } from '../../../Preview';
import type { SelectOption } from '../../../ui';
import type { ThumbnailKind } from '../../ChartThumbnail';

/**
 * Lane b. The logic behind Chart type: the gallery's groups and fit rules, the
 * question's roles, and the spec a suggestion produces. Pure. Constants are
 * declared with their final types; lane b fills them as each JSDoc says.
 */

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
export const COMPOSITION_GROUPS: readonly CompositionGroup[] = [];

/** Each tile's name: `compositionNames`, except range is "Interval". */
export const TILE_NAMES = {} as Readonly<Record<Composition, string>>;

/**
 * comparison "Comparison", change "Change over time", distribution
 * "Distribution", composition "Parts of a whole", geography "Geography",
 * relationships "Relationship", in that order.
 */
export const QUESTION_OPTIONS: readonly SelectOption<DesignQuestion>[] = [];

/** The roles each question needs, as Inspector.tsx:314-321. */
export const REQUIRED_ROLES = {} as Readonly<
  Record<DesignQuestion, readonly (keyof RecommendationRoles)[]>
>;

/** category "Categories", measure "Measure", time "Date", series "Series (optional)", secondMeasure "Second measure". */
export const ROLE_LABELS = {} as Readonly<Record<keyof RecommendationRoles, string>>;

/**
 * The composition `spec` is drawn as: a chart's mark (string or `{ type }`) when
 * it is a composition, with beeswarm, circle and point all `point`; `table` for
 * a table; null for a map or any other mark.
 */
export function compositionOf(spec: SupportedSpec): Composition | null {
  void spec;
  throw new Error('not implemented');
}

/**
 * Why `spec`'s plotted fields cannot make a `kind` chart, or undefined when they
 * can. Counts n numeric, t text and d date fields among `encodingFields(spec)`
 * by `fieldType` over `encodingRows(spec)`. Table always fits. Any other kind
 * with n = 0 gives "Needs one numeric column". Then: point needs n >= 2 ("Needs
 * two numeric columns"); range needs n >= 2 and t >= 1 ("Needs two numeric
 * columns and a category column"); bar needs t + d >= 1 and lollipop t >= 1,
 * with reasons lane b words in the same style.
 */
export function compositionFit(kind: Composition, spec: SupportedSpec): string | undefined {
  void kind;
  void spec;
  throw new Error('not implemented');
}

/**
 * The roles the fields block starts from: a chart's x, y, color and x2 fields
 * (ChartControls.tsx:33-39), or a table's or map's first two plotted fields with
 * no series or endpoint. Missing roles are ''.
 */
export function defaultRoles(spec: SupportedSpec): CompositionRoles {
  void spec;
  throw new Error('not implemented');
}

/** The thumbnail for `spec`'s tile: `map` for a map, `arc` for an arc chart, else its composition, else bar. */
export function thumbnailKind(spec: SupportedSpec): ThumbnailKind {
  void spec;
  throw new Error('not implemented');
}

/**
 * The spec pressing a suggestion commits: the recommendation's spec with `spec`'s
 * data, transform, row key, fields, theme, chrome, watermark and animation
 * (Inspector.tsx:380-404). Null when the recommendation or the result is not a
 * chart, table or map the editor supports.
 */
export function suggestionSpec(
  spec: SupportedSpec,
  recommendation: CompositionRecommendation,
): SupportedSpec | null {
  void spec;
  void recommendation;
  throw new Error('not implemented');
}
