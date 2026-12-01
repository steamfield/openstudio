/** Describes the ordered fields and labels shown in chart tooltips. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for tooltip operations. */
export const tooltipToolSpecs: ToolSpecs = {
  'tooltip.set': {
    description:
      'Choose tooltip fields in display order, with optional titles and number or date format strings. An empty fields list restores the default tooltip; empty titles and formats use defaults.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        fields: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              field: { type: 'string' },
              title: { type: 'string' },
              format: { type: 'string' },
            },
            required: ['field'],
          },
        },
      },
      required: ['fields'],
    },
    examples: {
      accepted: [{ fields: [{ field: 'Rate', title: 'Rate (%)', format: '.1f' }] }, { fields: [] }],
      rejected: [{ fields: 'Rate' }, {}],
    },
  },
};
