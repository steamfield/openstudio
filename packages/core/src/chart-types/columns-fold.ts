/** Recognizes the final fold whose outputs encode the chart's Values and Group by. */
import type { FoldTransform } from '@opendata-ai/openchart-core';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { deriveType } from './derive';
import { chartTypeDef } from './registry';
import { seriesField } from './shape';

/**
 * Reads a Columns fold only when it is last and both outputs match the chart's channels.
 * @throws Never.
 */
export function columnsFold(spec: SupportedSpec): FoldTransform | undefined {
  const chart = chartOf(spec);
  const fold = chart?.transform?.at(-1);
  if (!chart || !fold || !('fold' in fold) || fold.fold.length < 2 || !fold.as) return;
  const def = chartTypeDef(deriveType(spec));
  const valueChannel = def?.channels.values;
  const groupChannel = def?.channels.groupBy;
  const value = valueChannel ? chart.encoding[valueChannel] : undefined;
  const encodedGroup = groupChannel ? chart.encoding[groupChannel] : undefined;
  const group =
    groupChannel === 'color'
      ? seriesField(chart)
      : encodedGroup && 'field' in encodedGroup
        ? encodedGroup.field
        : def?.group === 'Parts of a whole'
          ? chart.encoding.facet?.field
          : undefined;
  return value && 'field' in value && fold.as[0] === group && fold.as[1] === value.field
    ? fold
    : undefined;
}
