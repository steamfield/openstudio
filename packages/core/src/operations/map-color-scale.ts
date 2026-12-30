/**
 * `map.setColorScale` (RFC 08): continuous or stepped region colors, refused unless the map
 * colors its regions by a column of numbers.
 */
import { DIVERGING_PALETTES } from '@opendata-ai/openchart-core';
import { editableScale } from '../chart-types/carry-over';
import { type ColorScaleModel, readColorScale, writeColorScale } from '../geography/color-scale';
import { andList, groupedValue, orList } from '../geography/wording';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { withSavedSetting } from '../refine/saved-settings';
import { mapOf } from '../spec-kind';
import { callInput, defineOperation } from './define';
import { type ColorScaleCall, notAMap, readColorScaleInput } from './map-input';
import { OperationRefusedError } from './types';

/** The first break that is not above the one before it, with that one, or undefined. */
function outOfOrder(breaks: readonly number[]): { before: number; after: number } | undefined {
  for (let index = 1; index < breaks.length; index += 1) {
    const before = breaks[index - 1] as number;
    const after = breaks[index] as number;
    if (after <= before) return { before, after };
  }
  return undefined;
}

/**
 * @throws {OperationRefusedError} For a measure that is not numeric, breaks out of order, or a
 * midpoint on a palette that is not diverging, each naming the value at fault.
 */
function setColorScale(project: StudioProject, model: ColorScaleModel): StudioProject {
  const map = mapOf(project.spec);
  if (!map) throw new OperationRefusedError(notAMap(project));
  const color = map.encoding.color;
  if (color?.type !== 'quantitative')
    throw new OperationRefusedError(
      color
        ? `${color.field} is not a column of numbers, so it has no color scale. Choose a numeric measure first.`
        : 'This map has no measure to color by. Choose a numeric measure first.',
    );
  if (model.mode === 'stepped' && model.method === 'custom') {
    const pair = outOfOrder(model.breaks);
    if (pair)
      throw new OperationRefusedError(
        `The break ${pair.after} comes after ${pair.before}. Put the breaks in ascending order.`,
      );
  } else if (model.midpoint !== undefined) {
    const scheme = color.scale?.scheme;
    if (scheme === undefined || !Object.hasOwn(DIVERGING_PALETTES, scheme))
      throw new OperationRefusedError(
        `The ${scheme ?? 'automatic'} palette has no midpoint. Choose ${orList(Object.keys(DIVERGING_PALETTES))} first.`,
      );
  }
  const previous = editableScale(map);
  const steps =
    model.mode === 'stepped'
      ? undefined
      : previous?.mode === 'stepped'
        ? { field: color.field, scale: previous }
        : project.refineSettings?.steps;
  return { ...withSavedSetting(project, 'steps', steps), spec: writeColorScale(map, model) };
}

/** The most breaks a label lists before it counts the rest. */
const LISTED_BREAKS = 4;

/** "3, 4 and 5", or "1, 2, 3, 4 and 2 more" past four breaks. */
function breakList(breaks: readonly number[]): string {
  const listed = breaks.slice(0, LISTED_BREAKS).map(groupedValue);
  const rest = breaks.length - listed.length;
  return rest > 0 ? `${listed.join(', ')} and ${rest} more` : andList(listed);
}

function midpointOf(model: ColorScaleModel): number | undefined {
  return model.mode === 'stepped' && model.method === 'custom' ? undefined : model.midpoint;
}

/** True when `after` is `before` with only its midpoint changed. */
function onlyMidpointChanged(before: ColorScaleModel | undefined, after: ColorScaleModel) {
  if (!before || midpointOf(before) === midpointOf(after)) return false;
  if (before.mode === 'continuous' || after.mode === 'continuous')
    return before.mode === after.mode;
  if (before.method === 'custom' || after.method === 'custom') return false;
  return before.method === after.method && before.classes === after.classes;
}

/** The scale as a sentence names it, with its midpoint: "on a continuous scale centered on 4". */
function scaleWords(model: ColorScaleModel): string {
  const midpoint = midpointOf(model);
  const centered = midpoint === undefined ? '' : ` centered on ${groupedValue(midpoint)}`;
  if (model.mode === 'continuous') return `on a continuous scale${centered}`;
  if (model.method === 'custom') return `in ${model.breaks.length + 1} custom steps`;
  const classing = model.method === 'quantile' ? 'equal counts' : 'equal ranges';
  return `in ${model.classes} steps with ${classing}${centered}`;
}

/**
 * The undo label for `model` written over the map's scale `before`: a moved midpoint or edited
 * custom breaks are named as such, anything else as the scale it now is.
 */
function colorScaleLabel(model: ColorScaleModel, before: StudioProject): string {
  const map = mapOf(before.spec);
  const previous = map?.encoding.color?.type === 'quantitative' ? readColorScale(map) : undefined;
  if (onlyMidpointChanged(previous, model)) {
    const midpoint = midpointOf(model);
    return midpoint === undefined
      ? 'Stop centering the map colors'
      : `Center the map colors on ${groupedValue(midpoint)}`;
  }
  const customBefore = previous?.mode === 'stepped' && previous.method === 'custom';
  if (customBefore && model.mode === 'stepped' && model.method === 'custom')
    return `Set the map breaks to ${breakList(model.breaks)}`;
  return `Color the map ${scaleWords(model)}`;
}

// A mode press has no method. Explicit steps from a script or a Split by edit take priority.
function resolveScale(input: ColorScaleModel | 'stepped', project: StudioProject): ColorScaleModel {
  if (input !== 'stepped') return input;
  const map = mapOf(project.spec);
  const saved = project.refineSettings?.steps;
  const previous = map ? readColorScale(map) : undefined;
  const steps = saved && saved.field === map?.encoding.color?.field ? saved.scale : undefined;
  const midpoint = previous && midpointOf(previous);
  if (midpoint === undefined && steps && steps.method !== 'quantile') return steps;
  return {
    mode: 'stepped',
    method: 'quantile',
    classes: steps?.method === 'quantile' ? steps.classes : 5,
    ...(midpoint === undefined ? {} : { midpoint }),
  };
}

/** `map.setColorScale`, listed in `mapOperations`. */
export const setColorScaleOperation = defineOperation({
  name: 'map.setColorScale',
  callInput: callInput<ColorScaleCall>(),
  parse: (input): ColorScaleModel | 'stepped' =>
    isPlainObject(input) && input.mode === 'stepped' && Object.keys(input).length === 1
      ? 'stepped'
      : readColorScaleInput(input),
  label: (input, project) => colorScaleLabel(resolveScale(input, project), project),
  run: (project, input) => setColorScale(project, resolveScale(input, project)),
});
