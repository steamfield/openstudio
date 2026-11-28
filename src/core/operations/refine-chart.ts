/** Applies chart Refine settings and names each change for history. */

import type { ChartSpec, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { refLabel } from '../chart-ref';
import { markOf } from '../chart-type';
import { assertCompositionObservations, encodingRows, fieldChannel } from '../composition';
import { type StudioProject, updateSpec } from '../project';
import { withSeriesColor } from '../series-style';
import { chartOf } from '../spec-kind';
import { defineOperation, readBoolean, readOneOf, readRef, readString } from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

const AXES = ['x', 'y'] as const;
const AXIS_NAMES = { x: 'horizontal axis', y: 'vertical axis' };
const ROLE_KEYS = ['x', 'y', 'color', 'facet', 'row', 'column'] as const;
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
type CategoryOrder = 'source' | 'ascending' | 'descending';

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

function axisConfig(channel: EncodingChannel) {
  return typeof channel.axis === 'object' && channel.axis ? channel.axis : {};
}

function roles(encoding: Encoding) {
  return ROLE_KEYS.map((key) => {
    const channel = encoding[key];
    return channel && 'field' in channel ? [channel.field, channel.type] : null;
  });
}

/**
 * Checks observation identities when a field role or type changes, then sets the encoding.
 * @throws {OperationRefusedError} When the new roles cannot draw the observations.
 * @throws {Error} When chart transforms fail to prepare the observations.
 */
export function checkedEncoding(chart: ChartSpec, encoding: Encoding): ChartSpec {
  if (JSON.stringify(roles(encoding)) !== JSON.stringify(roles(chart.encoding))) {
    const rows = encodingRows(chart);
    try {
      assertCompositionObservations(markOf(chart), encoding, rows);
    } catch (cause) {
      if (!(cause instanceof Error)) throw cause;
      throw new OperationRefusedError(cause.message, { cause });
    }
  }
  return { ...chart, encoding } as ChartSpec;
}

/** Sets endpoint visibility while retaining the authored label options. */
export function withEndpointLabels(
  chart: ChartSpec,
  choice: keyof typeof ENDPOINT_LABELS,
): ChartSpec {
  const { endpointLabels } = chart;
  if (typeof endpointLabels !== 'object' || !endpointLabels)
    return { ...chart, endpointLabels: choice === 'auto' ? undefined : choice === 'on' };
  const existing = { ...endpointLabels };
  if (choice === 'auto') delete existing.show;
  else existing.show = choice === 'on';
  return { ...chart, endpointLabels: Object.keys(existing).length ? existing : undefined };
}

/** Sets label density while retaining the authored options when labels are shown. */
export function withDataLabels(chart: ChartSpec, choice: keyof typeof DATA_LABELS): ChartSpec {
  const existing = typeof chart.labels === 'object' ? chart.labels : undefined;
  return { ...chart, labels: choice === 'none' ? false : { ...existing, density: choice } };
}

/** Sets whether the axis includes zero, leaving it to the chart for automatic. */
export function withZeroBaseline(
  channel: EncodingChannel,
  choice: keyof typeof BASELINES,
): EncodingChannel {
  return {
    ...channel,
    scale: { ...channel.scale, zero: choice === 'auto' ? undefined : choice === 'true' },
  };
}

/** Sets category sorting, with null retaining source order. */
export function withCategoryOrder(
  channel: EncodingChannel,
  choice: CategoryOrder,
): EncodingChannel {
  return { ...channel, sort: choice === 'source' ? null : choice };
}

/** Sets the area stack, with null drawing overlapping areas. */
export function withAreaComparison(
  chart: ChartSpec,
  choice: keyof typeof AREA_COMPARISONS,
): Encoding {
  const { y } = chart.encoding;
  return y
    ? { ...chart.encoding, y: { ...y, stack: choice === 'overlap' ? null : choice } }
    : chart.encoding;
}

function withNominalField(chart: ChartSpec, key: 'color' | 'facet', field: string) {
  const encoding = { ...chart.encoding };
  if (field) encoding[key] = { field, type: 'nominal' };
  else delete encoding[key];
  return checkedEncoding(chart, encoding);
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
      axisEdit(project, axis, (channel) => ({
        ...channel,
        axis: { ...axisConfig(channel), title },
      })),
  }),
  defineOperation({
    name: 'axis.setShown',
    parse: (input) => ({ axis: axisInput(input), shown: readBoolean(input, 'shown') }),
    label: ({ axis, shown }) => `${shown ? 'Show' : 'Hide'} the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, shown }) =>
      axisEdit(project, axis, (channel) => ({ ...channel, axis: shown ? {} : false })),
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
      axisEdit(project, axis, (channel) => ({
        ...channel,
        format,
        axis: { ...axisConfig(channel), format },
      })),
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
        return checkedEncoding(chart, { ...chart.encoding, x2: { field, type: 'quantitative' } });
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
    run: (project, field) => chartEdit(project, (chart) => withNominalField(chart, 'color', field)),
  }),
  defineOperation({
    name: 'colors.setSeriesColor',
    parse: seriesColorInput,
    label: ({ ref, color }, project) =>
      `Set ${ref.name ? refLabel(ref, project) : 'the blank series'} color to ${color}`,
    run: (project, { ref, color }) =>
      chartEdit(project, (chart) => withSeriesColor(chart, ref.name, color)),
  }),
  defineOperation({
    name: 'mark.setSmallMultiples',
    parse: (input) => readString(input, 'field'),
    label: (field) => (field ? `Split into small multiples by ${field}` : 'Use a single panel'),
    run: (project, field) => chartEdit(project, (chart) => withNominalField(chart, 'facet', field)),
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
      axisEdit(project, axis, (channel) => withCategoryOrder(channel, choice)),
  }),
];
