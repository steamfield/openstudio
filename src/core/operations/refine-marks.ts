/** Stack, spacing and line style edits for Refine. */
import type { ChartSpec, MarkDef } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { seriesField } from '../chart-types/shape';
import { encodingRows } from '../composition';
import { requireRefineOperation } from '../refine/controls';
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
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

function valueAxis(chart: ChartSpec): 'x' | 'y' {
  return chart.encoding.x?.type === 'quantitative' && chart.encoding.y?.type !== 'quantitative'
    ? 'x'
    : 'y';
}

function markNoun(chart: ChartSpec | null): string {
  return chart && markOf(chart) === 'area'
    ? 'areas'
    : chart && valueAxis(chart) === 'x'
      ? 'bars'
      : 'columns';
}

function boundedNumber(input: unknown, field: string, min: number, max: number): number {
  const value = readNumber(input, field);
  if (value < min || value > max)
    throw new OperationInputError(`“${field}” must be between ${min} and ${max}.`);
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

function withStack(chart: ChartSpec, choice: 'stacked' | 'grouped' | 'percent'): ChartSpec {
  if (!seriesField(chart))
    throw new OperationRefusedError('Choose a Group by column in Chart type first.');
  const axis = valueAxis(chart);
  const channel = chart.encoding[axis];
  if (!channel) throw new OperationRefusedError('Choose a Group by column in Chart type first.');
  const stack = choice === 'grouped' ? null : choice === 'percent' ? 'normalize' : 'zero';
  const next = { ...channel, stack };
  const config = typeof channel.axis === 'object' && channel.axis ? channel.axis : {};
  if (channel.axis !== false && channel.axis !== null) {
    if (choice === 'percent') next.axis = { ...config, format: '.0%' };
    else if (channel.stack === 'normalize' && config.format === '.0%') {
      const { format: _, ...withoutPercent } = config;
      next.axis = withoutPercent;
    }
  }
  return checkedEncoding(chart, { ...chart.encoding, [axis]: next });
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
      const noun = markNoun(chartOf(project.spec));
      if (choice === 'percent') return `Show ${noun} as share of total`;
      return `${choice === 'stacked' ? 'Stack' : noun === 'areas' ? 'Overlap' : 'Group'} the ${noun}`;
    },
    run: (project, { choice }) => {
      requireRefineOperation(project, 'mark.setStack');
      return chartEdit(project, (chart) => withStack(chart, choice));
    },
  }),
  defineOperation({
    name: 'bars.setSpacing',
    callInput: callInput<{ percent: number }>(),
    parse: (input) => {
      const percent = boundedNumber(input, 'percent', 0, 90);
      if (!Number.isInteger(percent))
        throw new OperationInputError('“percent” must be an integer.');
      return { percent };
    },
    label: ({ percent }, project) =>
      `Set ${markNoun(chartOf(project.spec)) === 'bars' ? 'bar' : 'column'} spacing to ${percent}%`,
    run: (project, { percent }) => {
      requireRefineOperation(project, 'bars.setSpacing');
      return chartEdit(project, (chart) => {
        const axis = valueAxis(chart) === 'x' ? 'y' : 'x';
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
