/**
 * `map.setColorScale` (RFC 08): continuous or stepped region colors, refused unless the map
 * colors its regions by a column of numbers.
 */
import { DIVERGING_PALETTES } from '@opendata-ai/openchart-core';
import { type ColorScaleModel, writeColorScale } from '../geography/color-scale';
import { orList } from '../geography/wording';
import type { StudioProject } from '../project';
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
  return { ...project, spec: writeColorScale(map, model) };
}

function colorScaleLabel(model: ColorScaleModel): string {
  if (model.mode === 'continuous') return 'Color the map on a continuous scale';
  if (model.method === 'custom') return `Color the map in ${model.breaks.length + 1} custom steps`;
  const classing = model.method === 'quantile' ? 'equal counts' : 'equal ranges';
  return `Color the map in ${model.classes} steps with ${classing}`;
}

/** `map.setColorScale`, listed in `mapOperations`. */
export const setColorScaleOperation = defineOperation({
  name: 'map.setColorScale',
  callInput: callInput<ColorScaleCall>(),
  parse: readColorScaleInput,
  label: colorScaleLabel,
  run: setColorScale,
});
