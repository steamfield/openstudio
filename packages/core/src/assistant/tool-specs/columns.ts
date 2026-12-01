/** Describes column role assignments and chart panel splitting. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for column assignment operations. */
export const columnsToolSpecs: ToolSpecs = {
  'columns.set': {
    description:
      'Assign columns to a role of the current chart type, in the supplied order. An empty columns list clears that role when the chart type allows it.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        role: { type: 'string', enum: ['labels', 'values', 'end', 'groupBy', 'x', 'y', 'size'] },
        columns: { type: 'array', items: { type: 'string' } },
      },
      required: ['role', 'columns'],
    },
    examples: {
      accepted: [
        { role: 'values', columns: ['Rate', 'Total'] },
        { role: 'groupBy', columns: [] },
      ],
      rejected: [{ role: 'values', columns: 'Rate' }, { columns: [] }],
    },
  },
  'columns.setSmallMultiples': {
    description:
      'Split the chart into small multiples using its Group by column or several Values when on is true. Set on to false to combine the panels.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { on: { type: 'boolean' } },
      required: ['on'],
    },
    examples: { accepted: [{ on: true }, { on: false }], rejected: [{ on: 'true' }, {}] },
  },
};
