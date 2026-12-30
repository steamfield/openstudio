/** Stack, spacing and line style edits for Refine. */
import type { ChartSpec, EncodingChannel, MarkDef } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { seriesField } from '../chart-types/shape';
import { encodingRows } from '../composition';
import { type StudioProject, updateSpec } from '../project';
import type { RefineSettings } from '../project-format/types';
import { requireRefineOperation } from '../refine/controls';
import { itemNoun, valueAxisOf } from '../refine/orientation';
import { axisConfigOf } from '../refine/readers';
import { withSavedSetting } from '../refine/saved-settings';
import { seriesNames } from '../series-style';
import { chartOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  type RefInput,
  readNumber,
  readOneOf,
  readOptional,
  readRef,
} from './define';
import { chartEdit } from './refine-chart-edit';
import { checkedEncoding } from './refine-chart-spec';
import { exchangePositions, positionNotice } from './stack-units';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

function boundedNumber(input: unknown, field: string, min: number, max: number): number {
  const value = readNumber(input, field);
  if (value < min || value > max)
    throw new OperationInputError(
      field === 'percent'
        ? `Use spacing from ${min}% to ${max}%.`
        : `Use a width from ${min} to ${max}.`,
    );
  return value;
}

function seriesStyleInput(input: unknown) {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'series')
    throw new OperationInputError('“ref” must name a series, such as “series:Acme”.');
  const lineStyle = readOptional(input, 'lineStyle', (value, field) =>
    readOneOf(value, field, ['solid', 'dashed', 'dotted']),
  );
  const strokeWidth = readOptional(input, 'strokeWidth', (value) =>
    boundedNumber(value, 'strokeWidth', 0.5, 8),
  );
  if (lineStyle === undefined && strokeWidth === undefined)
    throw new OperationInputError('“lineStyle” or “strokeWidth” is required.');
  return {
    ref,
    ...(lineStyle !== undefined && { lineStyle }),
    ...(strokeWidth !== undefined && { strokeWidth }),
  };
}

function withStack(project: StudioProject, choice: 'stacked' | 'grouped' | 'percent') {
  let chart = chartOf(project.spec);
  if (!chart || !seriesField(chart))
    throw new OperationRefusedError('Choose a Group by column in Chart type first.');
  const axis = valueAxisOf(chart);
  const channel = chart.encoding[axis];
  if (!channel) throw new OperationRefusedError('Choose a Group by column in Chart type first.');
  const stack = choice === 'grouped' ? null : choice === 'percent' ? 'normalize' : 'zero';
  const next: EncodingChannel = { ...channel, stack };
  const hidden = project.refineSettings?.[axis];
  const visible = channel.axis !== false && channel.axis !== null;
  const config = !visible && hidden?.field === channel.field ? hidden.axis : axisConfigOf(channel);
  const previous = project.refineSettings?.format;
  const percent = stack === 'normalize';
  if (percent === (channel.stack === 'normalize'))
    return updateSpec(project, checkedEncoding(chart, { ...chart.encoding, [axis]: next }));
  const outgoing: NonNullable<RefineSettings['units']> = { field: channel.field };
  const saved = project.refineSettings?.units;
  let changed = { ...config };
  if (percent) {
    project = withSavedSetting(
      project,
      'format',
      config.format ? { field: channel.field, value: config.format } : undefined,
    );
    // Normalized axes already use percentages. A forced format also multiplies raw tooltip values by 100.
    const { labelPrefix, labelSuffix, format: _format, ...rest } = config;
    changed = rest;
    const units = outgoing;
    if (labelPrefix !== undefined) units.labelPrefix = labelPrefix;
    if (labelSuffix !== undefined) units.labelSuffix = labelSuffix;
    if (channel.format !== undefined) units.channelFormat = channel.format;
    delete next.format;
    for (const key of ['labels', 'endpointLabels'] as const) {
      const labels: ChartSpec[typeof key] = chart[key];
      if (typeof labels !== 'object' || !labels) continue;
      const { prefix, suffix, format, ...style } = labels;
      if (prefix === undefined && suffix === undefined && format === undefined) continue;
      units[key] = {
        ...(prefix !== undefined && { prefix }),
        ...(suffix !== undefined && { suffix }),
        ...(format !== undefined && { format }),
      };
      chart = { ...chart, [key]: style };
    }
  } else {
    if (config.format === undefined || config.format === '.0%') {
      const { format: _, ...rest } = config;
      changed = previous?.field === channel.field ? { ...rest, format: previous.value } : rest;
    }
    const units = saved;
    if (units?.field === channel.field) {
      const { channelFormat, labels, endpointLabels, labelPrefix, labelSuffix } = units;
      changed = {
        ...(labelPrefix !== undefined && { labelPrefix }),
        ...(labelSuffix !== undefined && { labelSuffix }),
        ...changed,
      };
      if (
        channelFormat !== undefined &&
        channel.format === undefined &&
        config.format === undefined
      )
        next.format = channelFormat;
      if (labels)
        chart = {
          ...chart,
          labels: { ...labels, ...(typeof chart.labels === 'object' ? chart.labels : {}) },
        };
      if (endpointLabels)
        chart = {
          ...chart,
          endpointLabels: {
            ...endpointLabels,
            ...(typeof chart.endpointLabels === 'boolean'
              ? { show: chart.endpointLabels }
              : chart.endpointLabels),
          },
        };
    }
    project = withSavedSetting(project, 'format', undefined);
  }
  chart = exchangePositions(
    chart,
    axis,
    next,
    changed,
    saved?.field === channel.field ? saved : undefined,
    outgoing,
  );
  project = withSavedSetting(
    project,
    'units',
    Object.keys(outgoing).length > 1 ? outgoing : undefined,
  );
  if (Object.keys(changed).length || channel.axis !== undefined || hidden) {
    if (visible) next.axis = changed;
    else if (hidden)
      project = withSavedSetting(project, axis, { field: channel.field, axis: changed });
  }
  const edited = updateSpec(project, checkedEncoding(chart, { ...chart.encoding, [axis]: next }));
  const notice = positionNotice(outgoing, percent);
  return notice ? { project: edited, notice } : edited;
}

/** Mark operations preserve authored settings outside their controls. @throws Through each operation's parse and run. */
export const refineMarkOperations = [
  defineOperation({
    name: 'lines.setInterpolation',
    callInput: callInput<{ curve: 'monotone' | 'linear' | 'step' }>(),
    parse: (input) => ({ curve: readOneOf(input, 'curve', ['monotone', 'linear', 'step']) }),
    label: ({ curve }) =>
      ({
        monotone: 'Draw smooth lines',
        linear: 'Draw straight lines',
        step: 'Draw stepped lines',
      })[curve],
    run: (project, { curve }) => {
      requireRefineOperation(project, 'lines.setInterpolation');
      return chartEdit(project, (chart) => {
        const next = { ...chart };
        const mark: MarkDef & Pick<Extract<MarkDef, { type: 'line' }>, 'interpolate'> = {
          ...(typeof chart.mark === 'string' ? { type: chart.mark } : chart.mark),
        };
        if (curve === 'monotone') delete mark.interpolate;
        else mark.interpolate = curve;
        next.mark = mark;
        return next;
      });
    },
  }),
  defineOperation({
    name: 'lines.setPoints',
    callInput: callInput<{ choice: 'none' | 'all' | 'endpoints' }>(),
    parse: (input) => ({ choice: readOneOf(input, 'choice', ['none', 'all', 'endpoints']) }),
    label: ({ choice }) =>
      ({
        none: 'Hide points on the lines',
        all: 'Show points on the lines',
        endpoints: 'Show points at the line ends',
      })[choice],
    run: (project, { choice }) => {
      requireRefineOperation(project, 'lines.setPoints');
      return chartEdit(project, (chart) => {
        const next = { ...chart };
        const mark: MarkDef & Pick<Extract<MarkDef, { type: 'line' }>, 'point'> = {
          ...(typeof chart.mark === 'string' ? { type: chart.mark } : chart.mark),
        };
        if (choice === 'none') delete mark.point;
        else mark.point = choice === 'all' ? true : 'endpoints';
        next.mark = mark;
        if (choice === 'none' && chart.seriesStyles) {
          next.seriesStyles = Object.fromEntries(
            Object.entries(chart.seriesStyles).flatMap(([name, { showPoints: _, ...style }]) =>
              Object.keys(style).length ? [[name, style]] : [],
            ),
          );
        }
        return next;
      });
    },
  }),
  defineOperation({
    name: 'mark.setStack',
    callInput: callInput<{ choice: 'stacked' | 'grouped' | 'percent' }>(),
    parse: (input) => ({ choice: readOneOf(input, 'choice', ['stacked', 'grouped', 'percent']) }),
    label: ({ choice }, project) => {
      const chart = chartOf(project.spec);
      const noun = chart && markOf(chart) === 'area' ? 'areas' : itemNoun(chart, true);
      if (choice === 'percent') return `Show ${noun} as share of total`;
      return `${choice === 'stacked' ? 'Stack' : noun === 'areas' ? 'Overlap' : 'Group'} the ${noun}`;
    },
    run: (project, { choice }) => {
      requireRefineOperation(project, 'mark.setStack');
      return withStack(project, choice);
    },
  }),
  defineOperation({
    name: 'bars.setSpacing',
    callInput: callInput<{ percent: number }>(),
    parse: (input) => {
      const percent = boundedNumber(input, 'percent', 0, 90);
      if (!Number.isInteger(percent))
        throw new OperationInputError('Use a whole percentage for spacing, from 0% to 90%.');
      return { percent };
    },
    label: ({ percent }, project) => {
      const chart = chartOf(project.spec);
      const noun = itemNoun(chart);
      return `Set ${noun} spacing to ${percent}%`;
    },
    run: (project, { percent }) => {
      requireRefineOperation(project, 'bars.setSpacing');
      return chartEdit(project, (chart) => {
        const axis = valueAxisOf(chart) === 'x' ? 'y' : 'x';
        const channel = chart.encoding[axis];
        if (!channel) throw new OperationRefusedError('Bar spacing requires a category axis.');
        const key = channel.type === 'temporal' ? 'padding' : 'paddingInner';
        return checkedEncoding(chart, {
          ...chart.encoding,
          [axis]: {
            ...channel,
            scale: { ...channel.scale, [key]: percent / 100 },
          },
        });
      });
    },
  }),
  defineOperation({
    name: 'lines.setWidth',
    callInput: callInput<{ width: number }>(),
    parse: (input) => ({ width: boundedNumber(input, 'width', 0.5, 8) }),
    label: ({ width }) => `Set line width to ${width}`,
    run: (project, { width }) => {
      requireRefineOperation(project, 'lines.setWidth');
      return chartEdit(project, (chart) => {
        const next = { ...chart };
        next.mark = {
          ...(typeof chart.mark === 'string' ? { type: chart.mark } : chart.mark),
          strokeWidth: width,
        };
        return next;
      });
    },
  }),
  defineOperation({
    name: 'lines.setSeriesStyle',
    callInput: callInput<{
      ref: RefInput;
      lineStyle?: 'solid' | 'dashed' | 'dotted';
      strokeWidth?: number;
    }>(),
    parse: seriesStyleInput,
    label: ({ ref, lineStyle, strokeWidth }) => {
      const line = `the ${ref.name || 'blank'} line`;
      if (lineStyle !== undefined && strokeWidth !== undefined) return `Change ${line} style`;
      if (strokeWidth !== undefined) return `Set ${line} width to ${strokeWidth}`;
      return lineStyle === 'solid'
        ? `Make ${line} solid`
        : `${lineStyle === 'dashed' ? 'Dash' : 'Dot'} ${line}`;
    },
    run: (project, { ref, ...style }) => {
      requireRefineOperation(project, 'lines.setSeriesStyle');
      return chartEdit(project, (chart) => {
        if (!seriesNames(chart, encodingRows(chart)).includes(ref.name))
          throw new OperationRefusedError(
            `There is no ${ref.name || 'blank'} series in this chart.`,
          );
        return {
          ...chart,
          seriesStyles: {
            ...chart.seriesStyles,
            [ref.name]: { ...chart.seriesStyles?.[ref.name], ...style },
          },
        };
      });
    },
  }),
] as const satisfies readonly AnyOperationDef[];
