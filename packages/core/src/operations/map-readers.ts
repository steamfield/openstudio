/**
 * Operations behind Refine's Readers section on a choropleth and a symbol map (RFC 08, phase 5):
 * what a reader's tooltip lists and which keys the map draws. "Let readers zoom" is the existing
 * `map.setZoom`. The registry lists `mapReaderOperations`; an operation joins that list when it is
 * built, and nowhere else, and its name joins the `readers` section in `chart-types/metadata.ts`.
 *
 * Neither is built yet: both definitions below are the contract, and both refuse every call.
 */
import { namesText } from '../replace-notice';
import { callInput, defineOperation } from './define';
import { type AnyOperationDef, OperationRefusedError } from './types';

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
 * and `color` on symbols of one color, each with the reason the board writes beside the switch.
 */
export interface SetMapKeysCall {
  size?: boolean;
  color?: boolean;
}

const NOT_BUILT = 'This reader setting is not built yet.';

/** @throws {OperationRefusedError} Always, until the setting is built. */
function notBuilt(): never {
  throw new OperationRefusedError(NOT_BUILT);
}

/**
 * `map.setTooltip`. Labels: "Show City, State and Population in map tooltips", or "Use the default
 * map tooltip" for an empty list.
 * @throws {OperationRefusedError} Always, until it is built.
 */
export const setMapTooltipOperation = defineOperation({
  name: 'map.setTooltip',
  callInput: callInput<SetMapTooltipCall>(),
  parse: notBuilt,
  label: ({ fields }: SetMapTooltipCall) =>
    fields.length ? `Show ${namesText(fields)} in map tooltips` : 'Use the default map tooltip',
  run: notBuilt,
}) satisfies AnyOperationDef;

/**
 * `map.setKeys`. Labels, by the first field given in the order size, color: "Show the size key",
 * "Hide the size key", "Show the color key", "Hide the color key".
 * @throws {OperationRefusedError} Always, until it is built.
 */
export const setMapKeysOperation = defineOperation({
  name: 'map.setKeys',
  callInput: callInput<SetMapKeysCall>(),
  parse: notBuilt,
  label: ({ size, color }: SetMapKeysCall) =>
    size !== undefined
      ? `${size ? 'Show' : 'Hide'} the size key`
      : `${color ? 'Show' : 'Hide'} the color key`,
  run: notBuilt,
}) satisfies AnyOperationDef;

/** The Readers operations that are built, in registry order. Empty until they are built. */
export const mapReaderOperations = [] as const satisfies readonly AnyOperationDef[];
