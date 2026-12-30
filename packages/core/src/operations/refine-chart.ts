/** Applies chart Refine settings and names each change for history. */

import { markOf } from '../chart-type';
import { channelUnits } from '../chart-types/unit-defaults';
import { fieldChannel } from '../composition';
import { isDateFormat } from '../date-format';
import { isNumberFormat } from '../number-format';
import { requireRefineOperation } from '../refine/controls';
import { withSavedSetting } from '../refine/saved-settings';
import { chartOf } from '../spec-kind';
import { AXIS_NAMES, type Axis } from './axes';
import {
  callInput,
  defineOperation,
  readBoolean,
  readOneOf,
  readOptional,
  readString,
  readStringList,
} from './define';
import { axisEdit, axisInput, chartEdit } from './refine-chart-edit';
import {
  checkedEncoding,
  sortNoun,
  withAxisFormat,
  withAxisShown,
  withAxisTitle,
  withDataLabels,
  withEndpointLabels,
  withIntervalEndpoint,
  withNominalField,
  withSortOrder,
  withZeroBaseline,
} from './refine-chart-spec';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

// Editing a title or format also reveals a hidden axis. Start with its other settings.
function editAxisText(
  project: Parameters<typeof axisEdit>[0],
  axis: Axis,
  edit: Parameters<typeof axisEdit>[2],
) {
  const saved = project.refineSettings?.[axis];
  const edited = axisEdit(project, axis, (channel, chart) =>
    edit(
      channel.axis === false && saved?.field === channel.field
        ? { ...channel, axis: saved.axis }
        : channel,
      chart,
    ),
  );
  return saved ? withSavedSetting(edited, axis, undefined) : edited;
}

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

/** Every chart Refine operation, in the order the registry lists them. @throws Through each operation's parse and run. */
export const refineChartOperations = [
  defineOperation({
    name: 'axis.setField',
    callInput: callInput<{ axis: Axis; field: string }>(),
    parse: (input) => ({ axis: axisInput(input), field: readString(input, 'field') }),
    label: ({ axis, field }) => `Set the ${AXIS_NAMES[axis]} field to ${field}`,
    run: (project, { axis, field }) =>
      axisEdit(project, axis, (channel, chart) =>
        channel.field === field
          ? channel
          : channelUnits(fieldChannel(chart, field), project.columns),
      ),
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
      return editAxisText(project, axis, (channel) => withAxisTitle(channel, title));
    },
  }),
  defineOperation({
    name: 'axis.setShown',
    callInput: callInput<{ axis: Axis; shown: boolean }>(),
    parse: (input) => ({ axis: axisInput(input), shown: readBoolean(input, 'shown') }),
    label: ({ axis, shown }) => `${shown ? 'Show' : 'Hide'} the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, shown }) => {
      requireRefineOperation(project, 'axis.setShown');
      const channel = chartOf(project.spec)?.encoding[axis];
      const hidden = project.refineSettings?.[axis];
      const saved = channel?.axis ? { field: channel.field, axis: channel.axis } : hidden;
      const next = axisEdit(project, axis, (current) =>
        withAxisShown(
          shown && saved?.field === current.field ? { ...current, axis: saved.axis } : current,
          shown,
        ),
      );
      return withSavedSetting(next, axis, shown ? undefined : saved);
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
      const edited = editAxisText(project, axis, (channel) => {
        if (format && channel.type === 'quantitative' && !isNumberFormat(format))
          throw new OperationInputError(`“${format}” is not a number format, such as ,.1f.`);
        if (format && channel.type === 'temporal' && !isDateFormat(format))
          throw new OperationInputError(`“${format}” is not a date format, such as %b %Y.`);
        return withAxisFormat(channel, format);
      });
      return project.refineSettings?.format?.field === chartOf(project.spec)?.encoding[axis]?.field
        ? withSavedSetting(edited, 'format', undefined)
        : edited;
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
        if (chart.encoding.x2?.field === field) return chart;
        const endpoint = channelUnits({ field, type: 'quantitative' }, project.columns);
        return checkedEncoding(chart, withIntervalEndpoint(chart, endpoint));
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
