/** Refine operation definitions for refine-legend-labels. */
import type { LegendPosition } from '@opendata-ai/openchart-core';
import { requireRefineOperation } from '../refine/controls';
import { callInput, defineOperation, readOneOf } from './define';
import { chartEdit } from './refine-chart-edit';
import type { AnyOperationDef } from './types';

/** Legend operations preserve unrelated chart and legend settings. @throws Through each operation's parse and run. */
export const refineLegendLabelOperations = [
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
    parse(_input: unknown): { format?: string; prefix?: string; suffix?: string } {
      throw new Error('not implemented');
    },
    label() {
      throw new Error('not implemented');
    },
    run() {
      throw new Error('not implemented');
    },
  }),
  defineOperation({
    name: 'labels.setPlacement',
    callInput: callInput<{ placement: 'adaptive' | 'inside' | 'outside' }>(),
    parse(_input: unknown): { placement: 'adaptive' | 'inside' | 'outside' } {
      throw new Error('not implemented');
    },
    label() {
      throw new Error('not implemented');
    },
    run() {
      throw new Error('not implemented');
    },
  }),
] as const satisfies readonly AnyOperationDef[];
