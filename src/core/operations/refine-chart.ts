/** Applies chart Refine settings and names each change for history. */

import { markOf } from '../chart-type';
import { fieldChannel } from '../composition';
import { isNumberFormat } from '../number-format';
import { requireRefineOperation } from '../refine/controls';
import { chartOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  readBoolean,
  readOneOf,
  readOptional,
  readString,
  readStringList,
} from './define';
import { AXIS_NAMES, type Axis, axisEdit, axisInput, chartEdit } from './refine-chart-edit';
import {
  checkedEncoding,
  sortNoun,
  withAreaComparison,
  withAxisFormat,
  withAxisShown,
  withAxisTitle,
  withCategoryOrder,
  withDataLabels,
  withEndpointLabels,
  withIntervalEndpoint,
  withNominalField,
  withSortOrder,
  withZeroBaseline,
} from './refine-chart-spec';
import { isDateFormat } from './refine-table';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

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

/** Every chart Refine operation, in the order the registry lists them. @throws Through each operation's parse and run. */
export const refineChartOperations = [
  defineOperation({
    name: 'axis.setField',
    callInput: callInput<{ axis: Axis; field: string }>(),
    parse: (input) => ({ axis: axisInput(input), field: readString(input, 'field') }),
    label: ({ axis, field }) => `Set the ${AXIS_NAMES[axis]} field to ${field}`,
    run: (project, { axis, field }) =>
      axisEdit(project, axis, (channel, chart) => fieldChannel(chart, field, channel)),
  }),
  defineOperation({
    name: 'axis.setTitle',
    callInput: callInput<{ axis: Axis; title: string }>(),
    parse: (input) => ({ axis: axisInput(input), title: readString(input, 'title') }),
    label: ({ axis, title }) =>
      title
        ? `Set the ${AXIS_NAMES[axis]} title to “${title}”`
        : `Clear the ${AXIS_NAMES[axis]} title`,
    run: (project, { axis, title }) => {
      requireRefineOperation(project, 'axis.setTitle');
      return axisEdit(project, axis, (channel) => withAxisTitle(channel, title));
    },
  }),
  defineOperation({
    name: 'axis.setShown',
    callInput: callInput<{ axis: Axis; shown: boolean }>(),
    parse: (input) => ({ axis: axisInput(input), shown: readBoolean(input, 'shown') }),
    label: ({ axis, shown }) => `${shown ? 'Show' : 'Hide'} the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, shown }) => {
      requireRefineOperation(project, 'axis.setShown');
      return axisEdit(project, axis, (channel) => withAxisShown(channel, shown));
    },
  }),
  defineOperation({
    name: 'axis.setFormat',
    callInput: callInput<{ axis: Axis; format: string }>(),
    parse: (input) => ({
      axis: axisInput(input),
      format: readString(input, 'format') || undefined,
    }),
    label: ({ axis, format }) =>
      format
        ? `Set the ${AXIS_NAMES[axis]} format to “${format}”`
        : `Use automatic formatting on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, format }) => {
      requireRefineOperation(project, 'axis.setFormat');
      return axisEdit(project, axis, (channel) => {
        if (format && channel.type === 'quantitative' && !isNumberFormat(format))
          throw new OperationInputError(`“${format}” is not a number format, such as ,.1f.`);
        if (format && channel.type === 'temporal' && !isDateFormat(format))
          throw new OperationInputError(`“${format}” is not a date format, such as %b %Y.`);
        return withAxisFormat(channel, format);
      });
    },
  }),
  defineOperation({
    name: 'axis.setZeroBaseline',
    callInput: callInput<{ axis: Axis; choice: keyof typeof BASELINES }>(),
    parse: (input) => ({
      axis: axisInput(input),
      choice: readOneOf(input, 'choice', ['auto', 'true', 'false']),
    }),
    label: ({ axis, choice }) => `${BASELINES[choice]} on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, choice }) => {
      requireRefineOperation(project, 'axis.setZeroBaseline');
      return axisEdit(project, axis, (channel) => withZeroBaseline(channel, choice));
    },
  }),
  defineOperation({
    name: 'axis.setIntervalEndpoint',
    callInput: callInput<{ axis: Axis; field: string }>(),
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
    callInput: callInput<{ choice: keyof typeof ENDPOINT_LABELS }>(),
    parse: (input) => readOneOf(input, 'choice', ['auto', 'on', 'off']),
    label: (choice) => ENDPOINT_LABELS[choice],
    run: (project, choice) => {
      requireRefineOperation(project, 'labels.setEndpointLabels');
      return chartEdit(project, (chart) => withEndpointLabels(chart, choice));
    },
  }),
  defineOperation({
    name: 'labels.setDataLabels',
    callInput: callInput<{ choice: keyof typeof DATA_LABELS }>(),
    parse: (input) => readOneOf(input, 'choice', ['auto', 'none', 'all', 'endpoints']),
    label: (choice) => DATA_LABELS[choice],
    run: (project, choice) => {
      requireRefineOperation(project, 'labels.setDataLabels');
      return chartEdit(project, (chart) => withDataLabels(chart, choice));
    },
  }),
  defineOperation({
    name: 'mark.setSmallMultiples',
    callInput: callInput<{ field: string }>(),
    parse: (input) => readString(input, 'field'),
    label: (field) => (field ? `Split into small multiples by ${field}` : 'Use a single panel'),
    run: (project, field) =>
      chartEdit(project, (chart) =>
        checkedEncoding(chart, withNominalField(chart, 'facet', field)),
      ),
  }),
  defineOperation({
    name: 'mark.setAreaComparison',
    callInput: callInput<{ choice: keyof typeof AREA_COMPARISONS }>(),
    parse: (input) => readOneOf(input, 'choice', ['zero', 'normalize', 'overlap']),
    label: (choice) => AREA_COMPARISONS[choice],
    run: (project, choice) => {
      requireRefineOperation(project, 'mark.setAreaComparison');
      return chartEdit(project, (chart) => {
        if (markOf(chart) !== 'area' || !chart.encoding.y)
          throw new OperationRefusedError(
            'Area comparison requires an area chart with a vertical axis.',
          );
        return checkedEncoding(chart, withAreaComparison(chart, choice));
      });
    },
  }),
  defineOperation({
    name: 'sorting.setCategoryOrder',
    callInput: callInput<{ axis: Axis; choice: 'source' | 'ascending' | 'descending' }>(),
    parse: (input) => ({
      axis: axisInput(input),
      choice: readOneOf(input, 'choice', ['source', 'ascending', 'descending']),
    }),
    label: ({ axis, choice }) =>
      choice === 'source'
        ? `Use source order on the ${AXIS_NAMES[axis]}`
        : `Sort the ${AXIS_NAMES[axis]} in ${choice} order`,
    run: (project, { axis, choice }) => {
      requireRefineOperation(project, 'sorting.setCategoryOrder');
      return axisEdit(project, axis, (channel) => {
        if (channel.type !== 'nominal' && channel.type !== 'ordinal')
          throw new OperationRefusedError(
            `Category sorting requires a category field on the ${AXIS_NAMES[axis]}.`,
          );
        return withCategoryOrder(channel, choice);
      });
    },
  }),
  defineOperation({
    name: 'sorting.setOrder',
    callInput: callInput<{
      axis: Axis;
      by: 'data' | 'value' | 'name' | 'manual';
      descending: boolean;
      order?: string[];
    }>(),
    parse: (input) => {
      const axis = axisInput(input);
      const by = readOneOf(input, 'by', ['data', 'value', 'name', 'manual']);
      const descending = readBoolean(input, 'descending');
      if ((by === 'data' || by === 'manual') && descending)
        throw new OperationInputError(`“descending” must be false for ${by} order.`);
      const order = by === 'manual' ? readOptional(input, 'order', readStringList) : undefined;
      return { axis, by, descending, ...(order !== undefined && { order }) };
    },
    label: ({ by, descending }, project) => {
      const noun = sortNoun(chartOf(project.spec));
      if (by === 'data') return `Use data order for the ${noun}`;
      if (by === 'manual') return `Put the ${noun} in a hand-set order`;
      const direction =
        by === 'name'
          ? descending
            ? 'Z to A'
            : 'A to Z'
          : descending
            ? 'largest first'
            : 'smallest first';
      return `Sort the ${noun} by ${by}, ${direction}`;
    },
    run: (project, input) => {
      requireRefineOperation(project, 'sorting.setOrder');
      return chartEdit(project, (chart) => withSortOrder(chart, input));
    },
  }),
] as const satisfies readonly AnyOperationDef[];
