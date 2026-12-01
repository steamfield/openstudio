/** Describes bar spacing available to the assistant. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for bar operations. */
export const barsToolSpecs: ToolSpecs = {
  'bars.setSpacing': {
    description:
      'Set the gap between bars as a whole percentage from 0 to 90. Zero removes the gap.',
    input: {
      type: 'object',
      properties: { percent: { type: 'integer', minimum: 0, maximum: 90 } },
      required: ['percent'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ percent: 0 }, { percent: 90 }],
      rejected: [{ percent: '20' }, {}, { percent: 91 }, { percent: 20.5 }],
    },
  },
};
