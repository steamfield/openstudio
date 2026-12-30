/** Legend placement, visibility and value-label edits for Refine. */
import type { LegendPosition } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { isNumberFormat } from '../number-format';
import { highlightOf } from '../refine/color-controls';
import { requireRefineOperation } from '../refine/controls';
import { itemNoun, valueAxisOf } from '../refine/orientation';
import { dataLabelsValue, endpointLabelsValue } from '../refine/readers';
import { chartOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  readBoolean,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from './define';
import { chartEdit } from './refine-chart-edit';
import { requireAmountAffixes } from './refine-chart-spec';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

const LABEL_FIELDS = ['format', 'prefix', 'suffix'] as const;

function labelFormatInput(input: unknown) {
  readObject(input, []);
  const fields: { format?: string; prefix?: string; suffix?: string } = {};
  for (const key of LABEL_FIELDS) {
    const value = readOptional(input, key, readString);
    if (value !== undefined) fields[key] = value;
  }
  if (!Object.keys(fields).length)
    throw new OperationInputError('“format”, “prefix” or “suffix” is required.');
  if (fields.format && !isNumberFormat(fields.format))
    throw new OperationInputError(`“${fields.format}” is not a number format, such as ,.1f.`);
  return fields;
}

function labelFormatLabel(fields: { format?: string; prefix?: string; suffix?: string }): string {
  const present = LABEL_FIELDS.filter((key) => fields[key] !== undefined);
  if (present.length === 1 && fields[present[0]] === '') return `Clear the label ${present[0]}`;
  const parts = present.map((key) => (fields[key] ? `${key} to “${fields[key]}”` : `no ${key}`));
  const last = parts.pop();
  return `Set label ${parts.length ? `${parts.join(', ')} and ` : ''}${last}`;
}

/** Legend operations preserve unrelated chart and legend settings. @throws Through each operation's parse and run. */
export const refineLegendLabelOperations = [
  defineOperation({
    name: 'labels.setHighlightedOnly',
    callInput: callInput<{ on: boolean }>(),
    parse: (input) => ({ on: readBoolean(input, 'on') }),
    label: ({ on }, project) => {
      const chart = chartOf(project.spec);
      return on
        ? `Label only highlighted ${itemNoun(chart, true)}`
        : `Label every ${itemNoun(chart)}`;
    },
    run: (project, { on }) => {
      requireRefineOperation(project, 'labels.setHighlightedOnly');
      return chartEdit(project, (chart) => {
        if (dataLabelsValue(chart) === 'none')
          throw new OperationRefusedError('Show value labels first.');
        if (on && !highlightOf(chart).length)
          throw new OperationRefusedError('Turn on highlight first.');
        const labels = { ...(typeof chart.labels === 'object' ? chart.labels : {}) };
        if (on) labels.highlightedOnly = true;
        else delete labels.highlightedOnly;
        return { ...chart, labels };
      });
    },
  }),
  defineOperation({
    name: 'labels.setEndpointAffixes',
    callInput: callInput<{ prefix: string; suffix: string }>(),
    parse: (input) => ({
      prefix: readString(input, 'prefix'),
      suffix: readString(input, 'suffix'),
    }),
    label: ({ prefix, suffix }) => {
      if (!prefix && !suffix) return 'Clear the endpoint label prefix and suffix';
      return `Set the endpoint label ${[prefix && `prefix to “${prefix}”`, suffix && `suffix to “${suffix}”`].filter(Boolean).join(' and ')}`;
    },
    run: (project, { prefix, suffix }) => {
      requireRefineOperation(project, 'labels.setEndpointAffixes');
      return chartEdit(project, (chart) => {
        requireAmountAffixes(chart.encoding[valueAxisOf(chart)], prefix, suffix);
        if (endpointLabelsValue(chart) === 'off')
          throw new OperationRefusedError('Show endpoint labels first.');
        const endpointLabels = {
          ...(typeof chart.endpointLabels === 'boolean'
            ? { show: chart.endpointLabels }
            : chart.endpointLabels),
        };
        if (prefix) endpointLabels.prefix = prefix;
        else delete endpointLabels.prefix;
        if (suffix) endpointLabels.suffix = suffix;
        else delete endpointLabels.suffix;
        return { ...chart, endpointLabels };
      });
    },
  }),
  defineOperation({
    name: 'legend.setPosition',
    callInput: callInput<{ position: LegendPosition | 'auto' }>(),
    parse: (input) => ({
      position: readOneOf(input, 'position', [
        'auto',
        'top',
        'top-left',
        'right',
        'bottom',
        'bottom-right',
        'inline',
      ]),
    }),
    label: ({ position }) =>
      position === 'auto'
        ? 'Place the legend automatically'
        : position === 'inline'
          ? 'Move the legend inline'
          : `Move the legend to the ${position.replace('-', ' ')}`,
    run: (project, { position }) => {
      requireRefineOperation(project, 'legend.setPosition');
      return chartEdit(project, (chart) => {
        const legend = { ...chart.legend };
        if (position === 'auto') delete legend.position;
        else legend.position = position;
        return { ...chart, legend };
      });
    },
  }),
  defineOperation({
    name: 'legend.setShown',
    callInput: callInput<{ choice: 'auto' | 'on' | 'off' }>(),
    parse: (input) => ({ choice: readOneOf(input, 'choice', ['auto', 'on', 'off']) }),
    label: ({ choice }) =>
      choice === 'auto'
        ? 'Show the legend automatically'
        : choice === 'on'
          ? 'Show the legend'
          : 'Hide the legend',
    run: (project, { choice }) => {
      requireRefineOperation(project, 'legend.setShown');
      return chartEdit(project, (chart) => {
        const legend = { ...chart.legend };
        if (choice === 'auto') delete legend.show;
        else legend.show = choice === 'on';
        const next = { ...chart, legend };
        if (chart.encoding.color && 'field' in chart.encoding.color) {
          next.encoding = structuredClone(chart.encoding);
          if (next.encoding.color && 'field' in next.encoding.color)
            delete next.encoding.color.legend;
        }
        return next;
      });
    },
  }),
  defineOperation({
    name: 'labels.setFormat',
    callInput: callInput<{ format?: string; prefix?: string; suffix?: string }>(),
    parse: labelFormatInput,
    label: labelFormatLabel,
    run: (project, fields) => {
      requireRefineOperation(project, 'labels.setFormat');
      return chartEdit(project, (chart) => {
        requireAmountAffixes(chart.encoding[valueAxisOf(chart)], fields.prefix, fields.suffix);
        if (chart.labels === false) throw new OperationRefusedError('Show value labels first.');
        const labels = { ...(typeof chart.labels === 'object' ? chart.labels : {}) };
        for (const key of LABEL_FIELDS) {
          if (fields[key] === '') delete labels[key];
          else if (fields[key] !== undefined) labels[key] = fields[key];
        }
        if (markOf(chart) === 'arc') {
          if (!labels.format && (labels.prefix || labels.suffix))
            throw new OperationRefusedError(
              fields.format === ''
                ? 'Clear the prefix and suffix before switching to Automatic.'
                : 'Automatic shows shares. Choose a number format before adding a prefix or suffix.',
            );
          if (labels.format && (/%|p$/.test(labels.format) || labels.format === 'percent'))
            throw new OperationRefusedError(
              'Use Automatic for slice percentages. A number format applies to the amount.',
            );
        }
        return { ...chart, labels };
      });
    },
  }),
  defineOperation({
    name: 'labels.setPlacement',
    callInput: callInput<{ placement: 'adaptive' | 'inside' | 'outside' }>(),
    parse: (input) => ({
      placement: readOneOf(input, 'placement', ['adaptive', 'inside', 'outside']),
    }),
    label: ({ placement }, project) => {
      if (placement === 'adaptive') return 'Place labels automatically';
      const chart = chartOf(project.spec);
      const noun = itemNoun(chart, true);
      return `Place labels ${placement} the ${noun}`;
    },
    run: (project, { placement }) => {
      requireRefineOperation(project, 'labels.setPlacement');
      return chartEdit(project, (chart) => {
        if (chart.labels === false) throw new OperationRefusedError('Show value labels first.');
        return {
          ...chart,
          labels: { ...(typeof chart.labels === 'object' ? chart.labels : {}), placement },
        };
      });
    },
  }),
] as const satisfies readonly AnyOperationDef[];
