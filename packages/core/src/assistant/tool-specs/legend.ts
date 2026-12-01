/** Describes legend placement and visibility available to the assistant. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for legend operations. */
export const legendToolSpecs: ToolSpecs = {
  'legend.setPosition': {
    description:
      'Place the legend at a named position or inline beside the series. Use auto to restore automatic placement.',
    input: {
      type: 'object',
      properties: {
        position: {
          type: 'string',
          enum: ['auto', 'top', 'top-left', 'right', 'bottom', 'bottom-right', 'inline'],
        },
      },
      required: ['position'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ position: 'inline' }, { position: 'auto' }],
      rejected: [{ position: true }, {}, { position: 'left' }],
    },
  },
  'legend.setShown': {
    description: 'Show or hide the legend with on or off. Use auto for the chart default.',
    input: {
      type: 'object',
      properties: { choice: { type: 'string', enum: ['auto', 'on', 'off'] } },
      required: ['choice'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ choice: 'off' }, { choice: 'auto' }],
      rejected: [{ choice: false }, {}],
    },
  },
};
