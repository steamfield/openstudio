/** Describes the ordered fields and labels shown in chart tooltips. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for tooltip operations. */
export const tooltipToolSpecs: ToolSpecs = {
  'tooltip.set': {
    description:
      'For charts only, choose tooltip fields in display order, each naming a field the chart encodes with no field listed twice, and optional titles and d3-format for numbers or d3 time-format for dates. An empty fields list restores the default tooltip; empty titles and formats use defaults.',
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
              format: {
                type: 'string',
                description:
                  'd3-format for numbers, such as ,.1f, or d3 time-format for dates, such as %b %Y; empty uses the default.',
              },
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
