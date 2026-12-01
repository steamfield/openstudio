/** Describes column role assignments and chart panel splitting. */
import { CHART_TYPES } from '../../chart-types/registry';
import type { ToolSpecs } from '../json-schema';

const roleGuide = CHART_TYPES.map(
  ({ id, roles }) => `${id}: ${roles.map((role) => role.id).join(', ') || 'none'}`,
).join('; ');

/** Assistant tool specifications for column assignment operations. */
export const columnsToolSpecs: ToolSpecs = {
  'columns.set': {
    description: `Assign columns to a role of the current chart type in the supplied order; an empty list clears that role when allowed. Roles by type: ${roleGuide}; the context's column roles show the current assignment.`,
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
