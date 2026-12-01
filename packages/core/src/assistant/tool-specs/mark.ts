/** Describes stacking and panel grouping available to the assistant. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for mark operations. */
export const markToolSpecs: ToolSpecs = {
  'mark.setSmallMultiples': {
    description:
      'Split the chart into one panel per value of a data column. An empty field restores a single panel.',
    input: {
      type: 'object',
      properties: { field: { type: 'string' } },
      required: ['field'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ field: 'Region' }, { field: '' }],
      rejected: [{ field: null }, {}],
    },
  },
  'mark.setStack': {
    description:
      'Stack grouped series, show them grouped or overlapping, or normalize each stack to 100 percent. A grouping column must already be assigned.',
    input: {
      type: 'object',
      properties: { choice: { type: 'string', enum: ['stacked', 'grouped', 'percent'] } },
      required: ['choice'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ choice: 'stacked' }, { choice: 'percent' }],
      rejected: [{ choice: true }, {}],
    },
  },
};
