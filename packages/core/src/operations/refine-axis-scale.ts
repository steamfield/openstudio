/** Edits axis ranges, ticks, grids and affixes, or exchanges Cartesian channels. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { swappedSort } from '../chart-types/bar-rotation';
import { encodingRows } from '../composition';
import { requireRefineOperation } from '../refine/controls';
import { authoredDomainOf, axisConfigOf } from '../refine/readers';
import { chartOf } from '../spec-kind';
import { AXIS_NAMES, type Axis } from './axes';
import {
  callInput,
  defineOperation,
  readNullable,
  readNumber,
  readObject,
  readOneOf,
  readString,
} from './define';
import { axisEdit, axisInput, chartEdit } from './refine-chart-edit';
import { checkedEncoding, requireAmountAffixes } from './refine-chart-spec';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

function rangeInput(input: unknown) {
  const axis = axisInput(input);
  const min = readNullable(input, 'min', readNumber);
  const max = readNullable(input, 'max', readNumber);
  if (min !== null && max !== null && min >= max)
    throw new OperationInputError(`The minimum has to be below the maximum, ${max}.`);
  return { axis, min, max };
}

function withAxisRange(channel: EncodingChannel, min: number | null, max: number | null) {
  if (channel.type !== 'quantitative')
    throw new OperationRefusedError('Axis ranges apply to number axes.');
  if (channel.scale?.type === 'log' && min !== null && min <= 0)
    throw new OperationRefusedError('A log scale needs a minimum above zero.');
  if (channel.scale?.type === 'log' && max !== null && max <= 0)
    throw new OperationRefusedError('A log scale needs a maximum above zero.');
  const scale = { ...channel.scale };
  delete scale.domain;
  if (min === null) delete scale.domainMin;
  else scale.domainMin = min;
  if (max === null) delete scale.domainMax;
  else scale.domainMax = max;
  const next: EncodingChannel = { ...channel, scale };
  if (!Object.keys(scale).length) delete next.scale;
  return next;
}

function withScaleType(channel: EncodingChannel, chart: ChartSpec, type: 'linear' | 'log') {
  if (channel.type !== 'quantitative')
    throw new OperationRefusedError('Log scale applies to number axes.');
  if (type === 'log') {
    const count = encodingRows(chart).filter((row) => {
      const value = row[channel.field];
      if (value == null || (typeof value === 'string' && !value.trim())) return false;
      if (typeof value !== 'number' || !Number.isFinite(value))
        throw new OperationRefusedError(
          `Log scale needs finite numbers. Check the ${channel.field} column.`,
        );
      return value <= 0;
    }).length;
    if (count)
      throw new OperationRefusedError(
        `Log scale needs values above zero. ${count} ${count === 1 ? 'value is' : 'values are'} zero or below.`,
      );
    const { min, max } = authoredDomainOf(channel) ?? {};
    if (typeof min === 'number' && min <= 0)
      throw new OperationRefusedError(
        'Log scale needs a minimum above zero. Clear the range minimum first.',
      );
    if (typeof max === 'number' && max <= 0)
      throw new OperationRefusedError(
        'Log scale needs a maximum above zero. Clear the range maximum first.',
      );
  }
  const scale = { ...channel.scale };
  if (type === 'linear') delete scale.type;
  else scale.type = type;
  const next: EncodingChannel = { ...channel, scale };
  if (!Object.keys(scale).length) delete next.scale;
  return next;
}

function shownAxisConfig(channel: EncodingChannel, axis: Axis) {
  if (channel.axis === false || channel.axis === null)
    throw new OperationRefusedError(`Show the ${AXIS_NAMES[axis]} first.`);
  return axisConfigOf(channel);
}

function tickCountInput(input: unknown) {
  const axis = axisInput(input);
  const { count } = readObject(input, []);
  if (count === null || (typeof count === 'number' && Number.isInteger(count) && count >= 2))
    return { axis, count };
  throw new OperationInputError('Use 2 ticks or more.');
}

function withTickCount(channel: EncodingChannel, axis: Axis, count: number | null) {
  const config = { ...shownAxisConfig(channel, axis) };
  delete config.tickStep;
  if (count === null) delete config.tickCount;
  else config.tickCount = count;
  return { ...channel, axis: config };
}

function withTickStep(channel: EncodingChannel, axis: Axis, step: number | null) {
  if (channel.type !== 'quantitative')
    throw new OperationRefusedError('Tick intervals apply to number axes.');
  const config = { ...shownAxisConfig(channel, axis) };
  delete config.tickCount;
  if (step === null) delete config.tickStep;
  else config.tickStep = step;
  return { ...channel, axis: config };
}

function withGrid(channel: EncodingChannel, axis: Axis, choice: 'auto' | 'on' | 'off') {
  const config = { ...shownAxisConfig(channel, axis) };
  if (choice === 'auto') delete config.grid;
  else config.grid = choice === 'on';
  return { ...channel, axis: config };
}

function withAxisAffixes(channel: EncodingChannel, axis: Axis, prefix: string, suffix: string) {
  const config = { ...shownAxisConfig(channel, axis) };
  requireAmountAffixes(channel, prefix, suffix);
  if (prefix) config.labelPrefix = prefix;
  else delete config.labelPrefix;
  if (suffix) config.labelSuffix = suffix;
  else delete config.labelSuffix;
  return { ...channel, axis: config };
}

/** Axis operations preserve unrelated channel settings. @throws Through each operation's parse and run. */
export const refineAxisScaleOperations = [
  defineOperation({
    name: 'axis.setScaleType',
    callInput: callInput<{ axis: Axis; type: 'linear' | 'log' }>(),
    parse: (input) => ({
      axis: axisInput(input),
      type: readOneOf(input, 'type', ['linear', 'log']),
    }),
    label: ({ axis, type }) => `Use a ${type} scale on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, type }) => {
      requireRefineOperation(project, 'axis.setScaleType');
      return axisEdit(project, axis, (channel, chart) => withScaleType(channel, chart, type));
    },
  }),
  defineOperation({
    name: 'axis.setTickStep',
    callInput: callInput<{ axis: Axis; step: number | null }>(),
    parse: (input) => {
      const axis = axisInput(input);
      const step = readNullable(input, 'step', readNumber);
      if (step !== null && step <= 0) throw new OperationInputError('Use a tick interval above 0.');
      return { axis, step };
    },
    label: ({ axis, step }) =>
      step === null
        ? `Use automatic tick spacing on the ${AXIS_NAMES[axis]}`
        : `Show a tick every ${step} on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, step }) => {
      requireRefineOperation(project, 'axis.setTickStep');
      return axisEdit(project, axis, (channel) => withTickStep(channel, axis, step));
    },
  }),
  defineOperation({
    name: 'axis.setRange',
    callInput: callInput<{ axis: Axis; min: number | null; max: number | null }>(),
    parse: rangeInput,
    label: ({ axis, min, max }) => {
      if (min === null && max === null) return 'Use an automatic range';
      if (min === null) return `End the ${AXIS_NAMES[axis]} at ${max}`;
      if (max === null) return `Start the ${AXIS_NAMES[axis]} at ${min}`;
      return `Set the ${AXIS_NAMES[axis]} range to ${min} to ${max}`;
    },
    run: (project, { axis, min, max }) => {
      requireRefineOperation(project, 'axis.setRange');
      return axisEdit(project, axis, (channel) => withAxisRange(channel, min, max));
    },
  }),
  defineOperation({
    name: 'axis.setTickCount',
    callInput: callInput<{ axis: Axis; count: number | null }>(),
    parse: tickCountInput,
    label: ({ axis, count }) =>
      count === null
        ? `Use automatic ticks on the ${AXIS_NAMES[axis]}`
        : `Show about ${count} ticks on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, count }) => {
      requireRefineOperation(project, 'axis.setTickCount');
      return axisEdit(project, axis, (channel) => withTickCount(channel, axis, count));
    },
  }),
  defineOperation({
    name: 'axis.setGrid',
    callInput: callInput<{ axis: Axis; choice: 'auto' | 'on' | 'off' }>(),
    parse: (input) => ({
      axis: axisInput(input),
      choice: readOneOf(input, 'choice', ['auto', 'on', 'off']),
    }),
    label: ({ axis, choice }) =>
      choice === 'auto'
        ? `Use automatic gridlines on the ${AXIS_NAMES[axis]}`
        : `${choice === 'on' ? 'Show' : 'Hide'} gridlines on the ${AXIS_NAMES[axis]}`,
    run: (project, { axis, choice }) => {
      requireRefineOperation(project, 'axis.setGrid');
      return axisEdit(project, axis, (channel) => withGrid(channel, axis, choice));
    },
  }),
  defineOperation({
    name: 'axis.setAffixes',
    callInput: callInput<{ axis: Axis; prefix: string; suffix: string }>(),
    parse: (input) => ({
      axis: axisInput(input),
      prefix: readString(input, 'prefix'),
      suffix: readString(input, 'suffix'),
    }),
    label: ({ axis, prefix, suffix }) => {
      if (!prefix && !suffix) return `Clear the ${AXIS_NAMES[axis]} prefix and suffix`;
      const affixes = [prefix && `prefix to “${prefix}”`, suffix && `suffix to “${suffix}”`];
      return `Set the ${AXIS_NAMES[axis]} ${affixes.filter(Boolean).join(' and ')}`;
    },
    run: (project, { axis, prefix, suffix }) => {
      requireRefineOperation(project, 'axis.setAffixes');
      const edited = axisEdit(project, axis, (channel) =>
        withAxisAffixes(channel, axis, prefix, suffix),
      );
      const original = chartOf(project.spec);
      if (axis !== 'y' || !original || !['line', 'area'].includes(markOf(original))) return edited;
      const old = axisConfigOf(original.encoding.y);
      return chartEdit(edited, (chart) => {
        const ends =
          typeof chart.endpointLabels === 'boolean'
            ? { show: chart.endpointLabels }
            : { ...chart.endpointLabels };
        if (ends.valueField && ends.valueField !== chart.encoding.y?.field) return chart;
        // A distinct endpoint unit belongs to the author, even when the axis changes.
        if (!ends.prefix || ends.prefix === old.labelPrefix) {
          if (prefix) ends.prefix = prefix;
          else delete ends.prefix;
        }
        if (!ends.suffix || ends.suffix === old.labelSuffix) {
          if (suffix) ends.suffix = suffix;
          else delete ends.suffix;
        }
        return { ...chart, endpointLabels: Object.keys(ends).length ? ends : undefined };
      });
    },
  }),
  defineOperation({
    name: 'axis.swap',
    callInput: callInput<Record<string, never>>(),
    parse: () => ({}),
    label: () => 'Swap the axes',
    run: (project) => {
      requireRefineOperation(project, 'axis.swap');
      return chartEdit(project, (chart) =>
        checkedEncoding(chart, {
          ...chart.encoding,
          x: swappedSort(chart.encoding.y),
          y: swappedSort(chart.encoding.x),
        }),
      );
    },
  }),
] as const satisfies readonly AnyOperationDef[];
