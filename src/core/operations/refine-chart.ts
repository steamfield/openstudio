/** Applies chart Refine settings and names each change for history. */

import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { refLabel } from '../chart-ref';
import { markOf } from '../chart-type';
import { fieldChannel } from '../composition';
import { type StudioProject, updateSpec } from '../project';
import { withSeriesColor } from '../series-style';
import { chartOf } from '../spec-kind';
import { defineOperation, readBoolean, readOneOf, readRef, readString } from './define';
import {
  checkedEncoding,
  withAreaComparison,
  withAxisFormat,
  withAxisShown,
  withAxisTitle,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withIntervalEndpoint,
  withNominalField,
  withZeroBaseline,
} from './refine-chart-spec';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

const AXES = ['x', 'y'] as const;
const AXIS_NAMES = { x: 'horizontal axis', y: 'vertical axis' };
const BASELINES = {
  auto: 'Set an automatic baseline',
  true: 'Include zero',
  false: 'Fit the observations',
};
const ENDPOINT_LABELS = {
  auto: 'Set automatic endpoint labels',
  on: 'Show endpoint labels',
  off: 'Hide endpoint labels',
};
const DATA_LABELS = {
  auto: 'Set automatic data labels',
  none: 'Hide data labels',
  all: 'Show all data labels',
  endpoints: 'Show data labels at endpoints',
};
const AREA_COMPARISONS = {
  zero: 'Compare areas by stacked totals',
  normalize: 'Compare areas by share of total',
  overlap: 'Compare overlapping areas',
};

type Axis = (typeof AXES)[number];

function axisInput(input: unknown) {
  return readOneOf(input, 'axis', AXES);
}

function chartEdit(project: StudioProject, edit: (chart: ChartSpec) => ChartSpec): StudioProject {
  const chart = chartOf(project.spec);
  if (!chart)
    throw new OperationRefusedError('These settings apply to charts. Choose a chart type first.');
  const edited = edit(chart);
  return edited === chart ? project : updateSpec(project, edited);
}

function axisEdit(
  project: StudioProject,
  axis: Axis,
  edit: (channel: EncodingChannel, chart: ChartSpec) => EncodingChannel,
): StudioProject {
  return chartEdit(project, (chart) => {
    const channel = chart.encoding[axis];
    if (!channel) throw new OperationRefusedError(`This chart has no ${AXIS_NAMES[axis]}.`);
    return checkedEncoding(chart, { ...chart.encoding, [axis]: edit(channel, chart) });
  });
}

function seriesColorInput(input: unknown) {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'series')
    throw new OperationInputError('“ref” must name a series, such as “series:Acme”.');
  const color = readString(input, 'color');
  if (!/^#[0-9a-f]{6}$/i.test(color))
    throw new OperationInputError('“color” must be a six-digit hex color beginning with #.');
  return { ref, color: color.toLowerCase() };
}

/** Every chart Refine operation, in the order the registry lists them. */
export const refineChartOperations: readonly AnyOperationDef[] = [
  defineOperation({
    name: 'axis.setField',
    parse: (input) => ({ axis: axisInput(input), field: readString(input, 'field') }),
    label: ({ axis, field }) => `Set the ${AXIS_NAMES[axis]} field to ${field}`,
    run: (project, { axis, field }) =>
      axisEdit(project, axis, (channel, chart) => fieldChannel(chart, field, channel)),
  }),
  defineOperation({
    name: 'axis.setTitle',
    parse: (input) => ({ axis: axisInput(input), title: readString(input, 'title') }),
    label: ({ axis, title }) =>
      title
        ? `Set the ${AXIS_NAMES[axis]} title to “${title}”`
        : `Clear the ${AXIS_NAMES[axis]} title`,
    run: (project, { axis, title }) =>
      axisEdit(project, axis, (channel) => withAxisTitle(channel, title)),
  }),
  defineOperation({
    name: 'axis.setShown',
    parse: (input) => ({ axis: axisInput(input), shown: readBoolean(input, 'shown') }),
    label: ({ axis, shown }) => `${shown ? 'Show' : 'Hide'} the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, shown }) =>
      axisEdit(project, axis, (channel) => withAxisShown(channel, shown)),
  }),
  defineOperation({
    name: 'axis.setFormat',
    parse: (input) => ({
      axis: axisInput(input),
      format: readString(input, 'format') || undefined,
    }),
    label: ({ axis, format }) =>
      format
        ? `Set the ${AXIS_NAMES[axis]} format to “${format}”`
        : `Use automatic formatting on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, format }) =>
      axisEdit(project, axis, (channel) => withAxisFormat(channel, format)),
  }),
  defineOperation({
    name: 'axis.setZeroBaseline',
    parse: (input) => ({
      axis: axisInput(input),
      choice: readOneOf(input, 'choice', ['auto', 'true', 'false']),
    }),
    label: ({ axis, choice }) => `${BASELINES[choice]} on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, choice }) =>
      axisEdit(project, axis, (channel) => withZeroBaseline(channel, choice)),
  }),
  defineOperation({
    name: 'axis.setIntervalEndpoint',
    parse: (input) => ({ axis: axisInput(input), field: readString(input, 'field') }),
    label: ({ axis, field }) => `Set the ${AXIS_NAMES[axis]} interval endpoint to ${field}`,
    run: (project, { axis, field }) =>
      chartEdit(project, (chart) => {
        if (axis !== 'x' || markOf(chart) !== 'range')
          throw new OperationRefusedError(
            'Interval endpoints apply to the horizontal axis of an interval chart.',
          );
        return checkedEncoding(chart, withIntervalEndpoint(chart, field));
      }),
  }),
  defineOperation({
    name: 'labels.setEndpointLabels',
    parse: (input) => readOneOf(input, 'choice', ['auto', 'on', 'off']),
    label: (choice) => ENDPOINT_LABELS[choice],
    run: (project, choice) => chartEdit(project, (chart) => withEndpointLabels(chart, choice)),
  }),
  defineOperation({
    name: 'labels.setDataLabels',
    parse: (input) => readOneOf(input, 'choice', ['auto', 'none', 'all', 'endpoints']),
    label: (choice) => DATA_LABELS[choice],
    run: (project, choice) => chartEdit(project, (chart) => withDataLabels(chart, choice)),
  }),
  defineOperation({
    name: 'colors.setField',
    parse: (input) => readString(input, 'field'),
    label: (field) => (field ? `Color by ${field}` : 'Use one color'),
    run: (project, field) =>
      chartEdit(project, (chart) =>
        checkedEncoding(chart, withNominalField(chart, 'color', field)),
      ),
  }),
  defineOperation({
    name: 'colors.setSeriesColor',
    parse: seriesColorInput,
    label: ({ ref, color }, project) => `Set ${refLabel(ref, project)} color to ${color}`,
    run: (project, { ref, color }) =>
      chartEdit(project, (chart) => withSeriesColor(chart, ref.name, color)),
  }),
  defineOperation({
    name: 'mark.setSmallMultiples',
    parse: (input) => readString(input, 'field'),
    label: (field) => (field ? `Split into small multiples by ${field}` : 'Use a single panel'),
    run: (project, field) =>
      chartEdit(project, (chart) =>
        checkedEncoding(chart, withNominalField(chart, 'facet', field)),
      ),
  }),
  defineOperation({
    name: 'mark.setAreaComparison',
    parse: (input) => readOneOf(input, 'choice', ['zero', 'normalize', 'overlap']),
    label: (choice) => AREA_COMPARISONS[choice],
    run: (project, choice) =>
      chartEdit(project, (chart) => {
        if (markOf(chart) !== 'area' || !chart.encoding.y)
          throw new OperationRefusedError(
            'Area comparison requires an area chart with a vertical axis.',
          );
        return checkedEncoding(chart, withAreaComparison(chart, choice));
      }),
  }),
  defineOperation({
    name: 'sorting.setCategoryOrder',
    parse: (input) => ({
      axis: axisInput(input),
      choice: readOneOf(input, 'choice', ['source', 'ascending', 'descending']),
    }),
    label: ({ axis, choice }) =>
      choice === 'source'
        ? `Use source order on the ${AXIS_NAMES[axis]}`
        : `Sort the ${AXIS_NAMES[axis]} in ${choice} order`,
    run: (project, { axis, choice }) =>
      axisEdit(project, axis, (channel) => {
        if (channel.type !== 'nominal' && channel.type !== 'ordinal')
          throw new OperationRefusedError(
            `Category sorting requires a category field on the ${AXIS_NAMES[axis]}.`,
          );
        return withCategoryOrder(channel, choice);
      }),
  }),
];
