/**
 * Build and fit behavior for map types (RFC 08). The choropleth colors bundled or uploaded regions
 * by a value column, keyed on the `Region id` column that matching writes when the rows are
 * prepared. Which columns hold the places is decided here too, so the build and the operation that
 * records the match on the project read the same answer.
 */

import type { DataRow, EncodingChannel, GeoMapSpec } from '@opendata-ai/openchart-core';
import { CompositionError, visibleFields } from '../composition';
import { fieldType } from '../document';
import { NO_ROWS, TOO_FEW_COLUMNS } from '../geography/data-checks/value-checks';
import { featureIndex } from '../geography/feature-index';
import { suggestMatchColumns } from '../geography/match';
import { type LoadedGeography, REGION_KEY_FIELD } from '../geography/types';
import { chartOf, mapOf, type SupportedSpec } from '../spec-kind';
import { rowKeyOf } from './build-base';
import type { BuildContext, ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

/** A column the map can read, with the type its cells were read as. */
interface MapColumn {
  field: string;
  numeric: boolean;
}

/** The columns a map may read, in data order, leaving out identity fields and the row key. */
function mapColumns(spec: SupportedSpec): MapColumn[] {
  const rowKey = rowKeyOf(spec);
  return visibleFields(spec)
    .filter((field) => field !== rowKey && field !== REGION_KEY_FIELD)
    .map((field) => ({ field, numeric: fieldType(spec.data, field, spec.fields) === 'number' }));
}

/**
 * The columns a choropleth matches its places on: the one `suggestMatchColumns` picks from the
 * loaded set, or else the first text column (and else the first column), so a table that matches
 * nothing still makes a map whose places the author can then fix. Empty when the spec has no
 * columns.
 */
export function choroplethPlaceColumns(spec: SupportedSpec, geography: LoadedGeography): string[] {
  const columns = mapColumns(spec);
  const suggested = suggestMatchColumns(
    spec.data,
    columns.map(({ field }) => field),
    featureIndex(geography.geo),
  );
  if (suggested.length) return suggested;
  const fallback = columns.find(({ numeric }) => !numeric) ?? columns[0];
  return fallback ? [fallback.field] : [];
}

/**
 * The color channel: the first numeric column that is not a place column, or else the first
 * other column as categories. A numeric channel names its continuous scale, as
 * `map.setColorScale` writes it, because OpenChart draws a map color with no scale type in five
 * classes, and the Color section, the legend and the saved file must agree from the first draw.
 * @throws {CompositionError} When every column is a place column.
 */
function valueChannel(columns: readonly MapColumn[], places: readonly string[]): EncodingChannel {
  const others = columns.filter(({ field }) => !places.includes(field));
  const numeric = others.find((column) => column.numeric);
  if (numeric) return { field: numeric.field, type: 'quantitative', scale: { type: 'linear' } };
  const category = others[0];
  if (!category) throw new CompositionError(TOO_FEW_COLUMNS);
  return { field: category.field, type: 'nominal' };
}

/** The previous chart's or map's tooltip fields that the rows still hold. */
function keptTooltip(spec: SupportedSpec, rows: readonly DataRow[]): EncodingChannel[] {
  const tooltip = (chartOf(spec) ?? mapOf(spec))?.encoding.tooltip;
  const channels = Array.isArray(tooltip) ? tooltip : tooltip ? [tooltip] : [];
  const fields = new Set(rows.flatMap(Object.keys));
  return channels.filter(({ field }) => fields.has(field));
}

/** The document settings every build keeps: column types and roles, chrome, theme, footer, motion. */
const CARRIED_SETTINGS = ['fields', 'chrome', 'theme', 'watermark', 'animation'] as const;

/** The carried settings `spec` has set, leaving out the ones it does not. */
function carriedSettings(spec: SupportedSpec): Partial<GeoMapSpec> {
  return Object.fromEntries(
    CARRIED_SETTINGS.filter((key) => spec[key] !== undefined).map((key) => [key, spec[key]]),
  );
}

/**
 * The choropleth spec over `spec`'s rows and the loaded set, keeping the column types, chrome,
 * theme, footer, motion and tooltip of the chart it replaces.
 * @throws {CompositionError} When the spec has no rows or no column besides the places.
 */
function choroplethSpec(spec: SupportedSpec, geography: LoadedGeography): GeoMapSpec {
  if (!spec.data.length) throw new CompositionError(NO_ROWS);
  const color = valueChannel(mapColumns(spec), choroplethPlaceColumns(spec, geography));
  const tooltip = keptTooltip(spec, spec.data);
  return {
    type: 'map',
    data: spec.data,
    geo: { ...geography.geo },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color,
      ...(tooltip.length ? { tooltip } : {}),
    },
    ...carriedSettings(spec),
  };
}

/** The choropleth implementation. */
export const choroplethBehavior: ChartTypeBehavior = {
  /**
   * The reason a profile cannot make a choropleth, or undefined when it fits.
   * A map needs at least a place column and a value column.
   */
  fits(profile: ColumnProfile): string | undefined {
    return profile.columns.length < 2 ? TOO_FEW_COLUMNS : undefined;
  },
  /**
   * A map spec on `context.geography`'s `geo`, with `encoding.key` on `Region id` and
   * `encoding.color` on the value column. The match settings live on the project, not the spec,
   * and the `Region id` values are written when the project's rows are prepared.
   * @throws {CompositionError} When the spec has no rows or no column besides the places.
   * @throws {Error} When `context.geography` is missing, which `chartType.choose` rules out
   * before it builds, so it is a bug rather than a refusal.
   */
  build(spec: SupportedSpec, _assignment: ColumnAssignment, context?: BuildContext): SupportedSpec {
    if (!context?.geography)
      throw new Error('The choropleth build needs the loaded geography in its build context.');
    return choroplethSpec(spec, context.geography);
  },
};
