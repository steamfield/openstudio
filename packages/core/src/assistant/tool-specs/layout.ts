/** Describes chart motion and visualization attribution settings. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for layout operations. */
export const layoutToolSpecs: ToolSpecs = {
  'layout.setMotion': {
    description:
      'Set chart animation to the fluid or subtle preset, standard animation (default), or off. This setting requires a chart.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { choice: { type: 'string', enum: ['fluid', 'subtle', 'default', 'off'] } },
      required: ['choice'],
    },
    examples: {
      accepted: [{ choice: 'fluid' }, { choice: 'off' }],
      rejected: [{ choice: true }, {}],
    },
  },
  'layout.setWatermark': {
    description: 'Show the OpenChart attribution when watermark is true, or hide it when false.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { watermark: { type: 'boolean' } },
      required: ['watermark'],
    },
    examples: {
      accepted: [{ watermark: true }, { watermark: false }],
      rejected: [{ watermark: 'false' }, {}],
    },
  },
};
