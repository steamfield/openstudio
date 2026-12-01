/** Describes gallery choices and automatic chart suggestions for the assistant. */
import { CHART_TYPES } from '../../chart-types/registry';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const columnNames: JsonSchema = { type: 'array', items: { type: 'string' } };

/** Assistant tool specifications for chart-type operations. */
export const chartTypeToolSpecs: ToolSpecs = {
  'chartType.choose': {
    description:
      'Choose a gallery chart type, optionally assigning source columns to its roles. Omit assignment to choose columns automatically; map and custom parse but cannot be built by this tool.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        type: { type: 'string', enum: [...CHART_TYPES.map(({ id }) => id), 'map', 'custom'] },
        assignment: {
          type: 'object',
          additionalProperties: false,
          properties: {
            labels: columnNames,
            values: columnNames,
            end: columnNames,
            groupBy: columnNames,
            x: columnNames,
            y: columnNames,
            size: columnNames,
          },
        },
      },
      required: ['type'],
    },
    examples: {
      accepted: [
        { type: 'bar' },
        { type: 'point', assignment: { x: ['Year'], y: ['Rate'], size: [] } },
      ],
      rejected: [{ type: 1 }, {}],
    },
  },
  'chartType.applyFirstSuggestion': {
    description:
      'Choose the first suggested gallery type that can represent the current data. Pass an empty object to let the tool choose the type and columns.',
    input: { type: 'object', additionalProperties: false, properties: {}, required: [] },
    examples: { accepted: [{}, {}], rejected: [null, []], parseAccepts: [{ ignored: true }] },
  },
};
