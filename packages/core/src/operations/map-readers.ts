/**
 * Operations behind Refine's Readers section on a choropleth and a symbol map (RFC 08):
 * what a reader's tooltip lists and which keys the map draws, with the readings the section shows.
 * "Let readers zoom" is the existing `map.setZoom`. The registry lists `mapReaderOperations`, and
 * the `readers` section in `chart-types/metadata.ts` names both.
 *
 * The keys are written through `legend.show`, which hides or shows every key at once, so a symbol
 * map's size and color keys are on or off together while both are drawn. OpenChart 9.15 can hide
 * one point key alone (`legend: null` on the channel, tryopendata/openchart#203); these operations
 * do not use it yet.
 */
import type { EncodingChannel, GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { fieldChannel } from '../composition';
import { isSymbolMap, pointColorChannel } from '../geography/predicates';
import { REGION_KEY_FIELD } from '../geography/types';
import { type StudioProject, updateSpec } from '../project';
import { isPlainObject } from '../project-format/fields';
import { namesText } from '../replace-notice';
import { mapOf } from '../spec-kind';
import { callInput, defineOperation, readBoolean, readOptional, readStringList } from './define';
import { noSuchColumn, notAMap, placeColumns } from './map-input';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/**
 * What the Tooltip control sends to `map.setTooltip`: the columns a reader's tooltip lists, in
 * order, written to `encoding.tooltip` on a choropleth and `points.tooltip` on a symbol map. An
 * empty list goes back to OpenChart's default tooltip. `Region id` and a column the map data lacks
 * are refused.
 */
export interface SetMapTooltipCall {
  fields: string[];
}

/**
 * What the key switches send to `map.setKeys`; a field left out keeps its setting. `size` shows or
 * hides a symbol map's size key; `color` the color key, which is a choropleth's legend and a
 * symbol map's key for its color column. Refused: `size` on a choropleth or on symbols of one size,
 * `color` on symbols of one color or a choropleth with no color column, and, while a symbol map
 * draws both keys, a call that would show one and hide the other.
 */
export interface SetMapKeysCall {
  size?: boolean;
  color?: boolean;
}

/** Which keys a map can draw and whether each is shown; a key the map cannot draw is absent. */
export interface MapKeys {
  size?: boolean;
  color?: boolean;
}

const REGION_ID_TOOLTIP = `${REGION_KEY_FIELD} is written by the match and cannot show in a tooltip. Choose another column.`;
const ONE_SIZE =
  'Symbols are all one size, so there is no size key. Size them by a number column first.';
const ONE_COLOR =
  'Symbols are all one color, so there is no color key. Color them by a column first.';
const NO_SIZE_ON_REGIONS =
  'A choropleth has no size key; its key is the color key. Set the color key instead.';
const NO_COLOR_COLUMN =
  'This map colors no regions, so there is no color key. Choose a value to color by first.';
const KEYS_TOGETHER =
  'The size key and the color key show and hide together. Turn both on, or both off.';

/** @throws {OperationRefusedError} Naming what the chart is, when it is not a map. */
function requireMap(project: StudioProject): GeoMapSpec {
  const map = mapOf(project.spec);
  if (!map) throw new OperationRefusedError(notAMap(project));
  return map;
}

/** The channel or channels the map's tooltip lists: the points' on a symbol map, else the map's. */
function tooltipChannels(map: GeoMapSpec): unknown {
  return isSymbolMap(map) ? map.points?.tooltip : map.encoding.tooltip;
}

/**
 * The columns the map's tooltip lists, in order; `[]` for OpenChart's default tooltip. A column
 * the rows no longer have is still listed, so the section can say so.
 */
export function mapTooltipFields(map: GeoMapSpec): string[] {
  const channels = tooltipChannels(map);
  const list = Array.isArray(channels) ? channels : channels === undefined ? [] : [channels];
  return list.flatMap((channel) =>
    isPlainObject(channel) && typeof channel.field === 'string' ? [channel.field] : [],
  );
}

/** The columns a map's tooltip may list: every visible column but `Region id`. */
export function mapTooltipColumns(map: GeoMapSpec): string[] {
  return placeColumns(map);
}

/** The keys `map` can draw, each with whether it is shown (`legend.show` covers them all). */
export function mapKeys(map: GeoMapSpec): MapKeys {
  const shown = map.legend?.show !== false;
  if (!isSymbolMap(map)) return map.encoding.color ? { color: shown } : {};
  const points = map.points;
  return {
    ...(points?.size ? { size: shown } : {}),
    ...(pointColorChannel(points) ? { color: shown } : {}),
  };
}

/**
 * What OpenChart's default tooltip shows on `map`, as one line: a choropleth's region name and its
 * color column; a symbol's label column (or its name) and its color and size columns.
 */
export function defaultTooltipLine(map: GeoMapSpec): string {
  const parts = isSymbolMap(map)
    ? [
        map.points?.key?.field ?? 'each symbol’s name',
        pointColorChannel(map.points)?.field,
        map.points?.size?.field,
      ]
    : ['each region’s name', map.encoding.color?.field];
  // A column that both sizes and colors the symbols is one line in the tooltip, so it is named once.
  const shown = [...new Set(parts.filter((part): part is string => typeof part === 'string'))];
  return `Default shows ${namesText(shown)}.`;
}

/**
 * The list of columns, each named once.
 * @throws {OperationInputError} Naming “fields” when it is not a list of text or names a column twice.
 */
function readTooltipFields(input: unknown): SetMapTooltipCall {
  const fields = readStringList(input, 'fields');
  const repeated = fields.find((field, position) => fields.indexOf(field) !== position);
  if (repeated !== undefined)
    throw new OperationInputError(`“fields” lists “${repeated}” twice. Name each column once.`);
  return { fields };
}

/** The tooltip channels for `fields`, each typed as the map reads its column. */
function tooltipFor(map: GeoMapSpec, fields: readonly string[]): EncodingChannel[] {
  const available = mapTooltipColumns(map);
  return fields.map((field) => {
    if (field === REGION_KEY_FIELD) throw new OperationRefusedError(REGION_ID_TOOLTIP);
    if (!available.includes(field)) throw new OperationRefusedError(noSuchColumn(field, available));
    return fieldChannel(map, field);
  });
}

/** `layer` with its tooltip set to `channels`, or without one for an empty list. */
function withTooltip<T extends { tooltip?: EncodingChannel | EncodingChannel[] }>(
  layer: T,
  channels: EncodingChannel[],
): T {
  const { tooltip: _previous, ...rest } = layer;
  return (channels.length ? { ...rest, tooltip: channels } : rest) as T;
}

/**
 * The project with its map's tooltip listing `fields`.
 * @throws {OperationRefusedError} When it is not a map, or a field is `Region id` or missing.
 */
function setTooltip(project: StudioProject, { fields }: SetMapTooltipCall): StudioProject {
  const map = requireMap(project);
  const channels = tooltipFor(map, fields);
  const next: GeoMapSpec =
    isSymbolMap(map) && map.points
      ? { ...map, points: withTooltip<GeoMapPointsLayer>(map.points, channels) }
      : { ...map, encoding: withTooltip(map.encoding, channels) };
  return updateSpec(project, next);
}

/**
 * At least one of `size` and `color`, each true or false.
 * @throws {OperationInputError} Naming the field that is not true or false, or when neither is given.
 */
function readKeys(input: unknown): SetMapKeysCall {
  const size = readOptional(input, 'size', readBoolean);
  const color = readOptional(input, 'color', readBoolean);
  if (size === undefined && color === undefined)
    throw new OperationInputError('Set “size”, “color” or both to true or false.');
  return { ...(size !== undefined ? { size } : {}), ...(color !== undefined ? { color } : {}) };
}

/**
 * Whether the map's keys show after `call`.
 * @throws {OperationRefusedError} When a key the call names does not exist on this map, or the
 * call would part two keys OpenChart draws together.
 */
function keysShown(map: GeoMapSpec, call: SetMapKeysCall): boolean {
  const keys = mapKeys(map);
  const symbols = isSymbolMap(map);
  if (call.size !== undefined && keys.size === undefined)
    throw new OperationRefusedError(symbols ? ONE_SIZE : NO_SIZE_ON_REGIONS);
  if (call.color !== undefined && keys.color === undefined)
    throw new OperationRefusedError(symbols ? ONE_COLOR : NO_COLOR_COLUMN);
  const shown = map.legend?.show !== false;
  const size = call.size ?? shown;
  const color = call.color ?? shown;
  if (keys.size !== undefined && keys.color !== undefined && size !== color)
    throw new OperationRefusedError(KEYS_TOGETHER);
  return keys.size !== undefined ? size : color;
}

/**
 * The project with its map's keys shown or hidden as `call` asks.
 * @throws {OperationRefusedError} From {@link keysShown}, or when the project is not a map.
 */
function setKeys(project: StudioProject, call: SetMapKeysCall): StudioProject {
  const map = requireMap(project);
  const show = keysShown(map, call);
  if (show === (map.legend?.show !== false)) return project;
  const { show: _previous, ...legend } = map.legend ?? {};
  const next: GeoMapSpec = show
    ? { ...map, legend }
    : { ...map, legend: { ...legend, show: false } };
  if (show && Object.keys(legend).length === 0) delete next.legend;
  return updateSpec(project, next);
}

/** The undo label for `map.setKeys`: both keys together, else the first field in the order size, color. */
function keysLabel({ size, color }: SetMapKeysCall, before: StudioProject): string {
  const verb = (shown: boolean | undefined) => (shown ? 'Show' : 'Hide');
  const map = mapOf(before.spec);
  // A choropleth's only key is the switch named Legend.
  if (map && !isSymbolMap(map)) return `${verb(color)} the legend`;
  if (size !== undefined && size === color) return `${verb(size)} the size and color keys`;
  return size !== undefined ? `${verb(size)} the size key` : `${verb(color)} the color key`;
}

/**
 * `map.setTooltip`. Labels: "Show City, State and Population in map tooltips", or "Use the default
 * map tooltip" for an empty list.
 * @throws {OperationInputError} When `fields` is not a list of text or repeats a column.
 * @throws {OperationRefusedError} When the project is not a map, or a field is `Region id` or missing.
 */
export const setMapTooltipOperation = defineOperation({
  name: 'map.setTooltip',
  callInput: callInput<SetMapTooltipCall>(),
  parse: readTooltipFields,
  label: ({ fields }: SetMapTooltipCall) =>
    fields.length ? `Show ${namesText(fields)} in map tooltips` : 'Use the default map tooltip',
  run: setTooltip,
}) satisfies AnyOperationDef;

/**
 * `map.setKeys`. Labels: "Show the size key", "Hide the size key", "Show the color key", "Hide the
 * color key", and "Show the size and color keys" or "Hide the size and color keys" for both; on a
 * choropleth, "Show the legend" or "Hide the legend", as its switch is named.
 * @throws {OperationInputError} When neither key is given, or one is not true or false.
 * @throws {OperationRefusedError} When a key does not exist on the map, or the keys would part.
 */
export const setMapKeysOperation = defineOperation({
  name: 'map.setKeys',
  callInput: callInput<SetMapKeysCall>(),
  parse: readKeys,
  label: keysLabel,
  run: setKeys,
}) satisfies AnyOperationDef;

/** The Readers operations, in registry order. */
export const mapReaderOperations = [
  setMapTooltipOperation,
  setMapKeysOperation,
] as const satisfies readonly AnyOperationDef[];
