/** Maps authored chart settings to the option names shown in Refine. */

import type { EndpointLabelsChoice, ZeroBaselineChoice } from '@openstudio/core/refine/readers';
import type { SegmentedOption, SelectOption } from '../../../ui';

/** Axis grid choices in display order. @throws Never. */
export const GRID_OPTIONS: readonly SegmentedOption<'auto' | 'on' | 'off'>[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
];

/** Automatic, Shown, "Hidden · use legend". @throws Never. */
export const ENDPOINT_LABEL_OPTIONS: readonly SelectOption<EndpointLabelsChoice>[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'on', label: 'Shown' },
  { value: 'off', label: 'Hidden · use legend' },
];
/** "Automatic for this chart", "Include zero", "Fit the observations". @throws Never. */
export const ZERO_BASELINE_OPTIONS: readonly SelectOption<ZeroBaselineChoice>[] = [
  { value: 'auto', label: 'Automatic for this chart' },
  { value: 'true', label: 'Include zero' },
  { value: 'false', label: 'Fit the observations' },
];
/** Bar stack choices in display order. @throws Never. */
export const STACK_OPTIONS_BARS: readonly SegmentedOption<'grouped' | 'stacked' | 'percent'>[] = [
  { value: 'grouped', label: 'Grouped' },
  { value: 'stacked', label: 'Stacked' },
  { value: 'percent', label: 'Percent' },
];
/** Area stack choices in display order. @throws Never. */
export const STACK_OPTIONS_AREAS: readonly SegmentedOption<'grouped' | 'stacked' | 'percent'>[] = [
  { value: 'grouped', label: 'Overlapping' },
  { value: 'stacked', label: 'Stacked' },
  { value: 'percent', label: 'Percent' },
];
/** Value label placement choices. @throws Never. */
export const PLACEMENT_OPTIONS: readonly SegmentedOption<'adaptive' | 'inside' | 'outside'>[] = [
  { value: 'adaptive', label: 'Automatic' },
  { value: 'inside', label: 'Inside' },
  { value: 'outside', label: 'Outside' },
];
/** Series stroke patterns, including authored dotted lines. @throws Never. */
export const LINE_STYLE_OPTIONS: readonly SegmentedOption<'solid' | 'dashed' | 'dotted'>[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
];
