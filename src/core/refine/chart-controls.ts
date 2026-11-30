/** Reads chart Refine settings and identifies the paths each operation changes. */
import type { Axis } from '../operations/refine-chart-edit';
import type { RefineControl } from './controls';
import {
  areaComparisonValue,
  axisShownOf,
  axisTitleOf,
  categoryOrderValue,
  dataLabelsValue,
  endpointLabelsValue,
  sortOf,
  zeroBaselineValue,
} from './readers';

/** Read-back controls for chart settings. @throws Never. */
export const CHART_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'sorting.setOrder': {
    read: (chart, { axis }) => ({ axis, ...sortOf(chart, axis) }),
    touches: (_chart, { axis }) => [`/encoding/${axis}/sort`],
  } satisfies RefineControl<{
    axis: Axis;
    by: 'data' | 'value' | 'name' | 'manual';
    descending: boolean;
    order?: string[];
  }>,
  'axis.setTitle': {
    read: (chart, { axis }) => ({
      axis,
      title: chart.encoding[axis] ? axisTitleOf(chart.encoding[axis]) : '',
    }),
    touches: (_chart, { axis }) => [`/encoding/${axis}/axis`],
  } satisfies RefineControl<{ axis: Axis; title: string }>,
  'axis.setShown': {
    read: (chart, { axis }) => ({
      axis,
      shown: chart.encoding[axis] ? axisShownOf(chart.encoding[axis]) : true,
    }),
    touches: (_chart, { axis }) => [`/encoding/${axis}/axis`],
  } satisfies RefineControl<{ axis: Axis; shown: boolean }>,
  'axis.setFormat': {
    read: (chart, { axis }) => ({ axis, format: chart.encoding[axis]?.format }),
    touches: (_chart, { axis }) => [`/encoding/${axis}/format`, `/encoding/${axis}/axis`],
  } satisfies RefineControl<{ axis: Axis; format: string | undefined }>,
  'axis.setZeroBaseline': {
    read: (chart, { axis }) => ({
      axis,
      choice: chart.encoding[axis] ? zeroBaselineValue(chart.encoding[axis]) : 'auto',
    }),
    touches: (_chart, { axis }) => [`/encoding/${axis}/scale/zero`],
  } satisfies RefineControl<{ axis: Axis; choice: 'auto' | 'true' | 'false' }>,
  'labels.setEndpointLabels': {
    read: (chart) => endpointLabelsValue(chart),
    touches: () => ['/endpointLabels'],
  } satisfies RefineControl<'auto' | 'on' | 'off'>,
  'labels.setDataLabels': {
    read: (chart) => dataLabelsValue(chart),
    touches: () => ['/labels'],
  } satisfies RefineControl<'auto' | 'none' | 'all' | 'endpoints'>,
  'mark.setAreaComparison': {
    read: (chart) => areaComparisonValue(chart),
    touches: () => ['/encoding/y/stack'],
  } satisfies RefineControl<'zero' | 'normalize' | 'overlap'>,
  'sorting.setCategoryOrder': {
    read: (chart, { axis }) => {
      const channel = chart.encoding[axis];
      const choice = channel ? categoryOrderValue(channel) : 'source';
      return { axis, choice: choice === 'custom' ? 'source' : choice };
    },
    touches: (_chart, { axis }) => [`/encoding/${axis}/sort`],
  } satisfies RefineControl<{ axis: Axis; choice: 'source' | 'ascending' | 'descending' }>,
};
