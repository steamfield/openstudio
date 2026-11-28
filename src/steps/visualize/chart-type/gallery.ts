import type {
  CompositionRecommendation,
  DesignQuestion,
  VizSpec,
} from '@opendata-ai/openchart-core';
import type { RecommendationRoles } from '@opendata-ai/openchart-engine';
import {
  type Composition,
  type CompositionRoles,
  compose,
  compositionNames,
  encodingFields,
  encodingRows,
  visibleFields,
} from '../../../composition';
import { fieldType } from '../../../document';
import { isSupported, type SupportedSpec } from '../../../Preview';
import type { SelectOption } from '../../../ui';
import type { ThumbnailKind } from '../../ChartThumbnail';
import { chartOf, mapOf, tableOf } from '../../spec';

/**
 * Lane b. The logic behind Chart type: the gallery's groups and fit rules, the
 * question's roles, and the spec a suggestion produces. Pure.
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
export const COMPOSITION_GROUPS: readonly CompositionGroup[] = [
  { name: 'Bars and columns', kinds: ['bar', 'lollipop', 'range'] },
  { name: 'Lines and areas', kinds: ['line', 'area'] },
  { name: 'Distribution', kinds: ['histogram'] },
  { name: 'Correlation', kinds: ['point'] },
  { name: 'Tables and maps', kinds: ['table'] },
];

/** Each tile's name: `compositionNames`, except range is "Interval". */
export const TILE_NAMES: Readonly<Record<Composition, string>> = {
  ...compositionNames,
  range: 'Interval',
};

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

/** The roles each question needs, as Inspector.tsx:314-321. */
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

const POINT_MARKS: ReadonlySet<string> = new Set(['point', 'circle', 'beeswarm']);

/** A chart's mark name, whether written as a string or as `{ type }`. */
function markOf(chart: NonNullable<ReturnType<typeof chartOf>>): string {
  return typeof chart.mark === 'string' ? chart.mark : chart.mark.type;
}

/**
 * The composition `spec` is drawn as: a chart's mark (string or `{ type }`) when
 * it is a composition, with beeswarm, circle and point all `point`; `table` for
 * a table; null for a map or any other mark.
 */
export function compositionOf(spec: SupportedSpec): Composition | null {
  if (tableOf(spec)) return 'table';
  const chart = chartOf(spec);
  if (!chart) return null;
  const mark = markOf(chart);
  if (POINT_MARKS.has(mark)) return 'point';
  return mark in compositionNames ? (mark as Composition) : null;
}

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

/**
 * The roles the fields block starts from: a chart's x, y, color and x2 fields
 * (ChartControls.tsx:33-39), or a table's or map's first two plotted fields with
 * no series or endpoint. Missing roles are ''.
 */
export function defaultRoles(spec: SupportedSpec): CompositionRoles {
  const chart = chartOf(spec);
  if (!chart) {
    const [x = '', y = ''] = encodingFields(spec);
    return { x, y, series: '', end: '' };
  }
  const { color } = chart.encoding;
  return {
    x: chart.encoding.x?.field ?? '',
    y: chart.encoding.y?.field ?? '',
    series: color && 'field' in color ? (color.field ?? '') : '',
    end: chart.encoding.x2?.field ?? '',
  };
}

/**
 * The spec pressing the `kind` tile commits: null when `kind` is already in use,
 * so the press keeps the chart's axes, labels and annotations; otherwise
 * `compose(spec, kind, roles)`, which throws when the roles cannot make it.
 */
export function pickedSpec(
  spec: SupportedSpec,
  kind: Composition,
  roles: CompositionRoles,
): SupportedSpec | null {
  return kind === compositionOf(spec) ? null : compose(spec, kind, roles);
}

/** The thumbnail for `spec`'s tile: `map` for a map, `arc` for an arc chart, else its composition, else bar. */
export function thumbnailKind(spec: SupportedSpec): ThumbnailKind {
  if (mapOf(spec)) return 'map';
  const chart = chartOf(spec);
  if (chart && markOf(chart) === 'arc') return 'arc';
  return compositionOf(spec) ?? 'bar';
}

/** The row key `spec` identifies its rows by, if any. */
function rowKeyOf(spec: SupportedSpec): string | undefined {
  return tableOf(spec)?.rowKey ?? chartOf(spec)?.encoding.key?.field;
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
  const recommended = recommendation.spec;
  if (!isSupported(recommended)) return null;
  const rowKey = rowKeyOf(spec);
  const transform = chartOf(spec)?.transform;
  const next = {
    ...recommended,
    data: spec.data,
    ...(transform ? { transform } : {}),
    ...(!('type' in recommended) && rowKey
      ? { encoding: { ...recommended.encoding, key: { field: rowKey, type: 'nominal' as const } } }
      : {}),
    fields: spec.fields,
    theme: spec.theme,
    chrome: spec.chrome,
    watermark: spec.watermark,
    animation: spec.animation,
  } as VizSpec;
  return isSupported(next) ? next : null;
}
