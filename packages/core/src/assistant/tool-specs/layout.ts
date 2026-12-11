/** Describes visualization height, motion, logos and attribution settings. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for layout operations. */
export const layoutToolSpecs: ToolSpecs = {
  'layout.setLogo': {
    description: 'Show or hide the theme logo. The logo can be shown only when the theme has one.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { show: { type: 'boolean' } },
      required: ['show'],
    },
    examples: {
      accepted: [{ show: false }, { show: true }],
      rejected: [{ show: 'false' }, {}],
    },
  },
  'layout.setHeight': {
    description:
      'Set the chart or map height to a whole number from 200 to 2400 px (320 minimum for small multiples). Null resets to Auto; refused for tables, which grow with their rows.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { height: { type: ['number', 'null'] } },
      required: ['height'],
    },
    examples: {
      accepted: [{ height: 600 }, { height: null }],
      rejected: [{ height: '600' }, {}],
    },
  },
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
