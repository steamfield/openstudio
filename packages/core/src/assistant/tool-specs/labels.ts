/** Describes value-label formatting and placement available to the assistant. */
import type { JsonSchema, ToolSpecs } from '../json-schema';

const text: JsonSchema = { type: 'string' };
const numberFormat: JsonSchema = {
  type: 'string',
  pattern:
    '^(?:ordinal|compact|percent|currency|(?:(?:.)?[<>=^])?[+\\-( ]?[$#]?0?\\d*,?(?:\\.\\d+)?~?[a-zA-Z%]?)$',
  description:
    'A named or d3 number format without a literal suffix; use suffix for unit text. Empty clears the format.',
};

/** Assistant tool specifications for label operations. */
export const labelsToolSpecs: ToolSpecs = {
  'labels.setDataLabels': {
    description:
      'Show value labels automatically, at every observation, only at endpoints, or hide them with none. Auto restores automatic label density.',
    input: {
      type: 'object',
      properties: { choice: { type: 'string', enum: ['auto', 'none', 'all', 'endpoints'] } },
      required: ['choice'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ choice: 'all' }, { choice: 'none' }, { choice: 'auto' }],
      rejected: [{ choice: true }, {}],
    },
  },
  'labels.setEndpointAffixes': {
    description:
      'Add a prefix and suffix, such as currency or unit text, to visible endpoint labels. An empty string clears that affix.',
    input: {
      type: 'object',
      properties: { prefix: text, suffix: text },
      required: ['prefix', 'suffix'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { prefix: '$', suffix: ' million' },
        { prefix: '', suffix: '' },
      ],
      rejected: [{ prefix: 2, suffix: '' }, { prefix: '' }],
    },
  },
  'labels.setEndpointLabels': {
    description:
      'Show or hide series endpoint labels with on or off. Use auto for automatic visibility.',
    input: {
      type: 'object',
      properties: { choice: { type: 'string', enum: ['auto', 'on', 'off'] } },
      required: ['choice'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ choice: 'on' }, { choice: 'auto' }],
      rejected: [{ choice: false }, {}],
    },
  },
  'labels.setFormat': {
    description:
      'Set any of format, prefix and suffix on value labels, using a named or d3 number format and separate text for units. Omitted fields stay unchanged; an empty string clears that field, and at least one field is required.',
    input: {
      type: 'object',
      properties: { format: numberFormat, prefix: text, suffix: text },
      anyOf: [
        { properties: { format: numberFormat }, required: ['format'] },
        { properties: { prefix: text }, required: ['prefix'] },
        { properties: { suffix: text }, required: ['suffix'] },
      ],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { format: ',.1f', prefix: '$', suffix: ' million' },
        { format: '' },
        { suffix: '%' },
        { format: 'compact' },
      ],
      rejected: [{ format: 1 }, {}, { format: '!!!' }, { format: '.0%%' }],
      parseAccepts: [{ format: '.1f kg' }],
    },
  },
  'labels.setHighlightedOnly': {
    description:
      'Use on true to label only highlighted marks, or false to label all eligible marks. Value labels must be visible, and limiting them requires an active highlight.',
    input: {
      type: 'object',
      properties: { on: { type: 'boolean' } },
      required: ['on'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ on: true }, { on: false }],
      rejected: [{ on: 'true' }, {}],
    },
  },
  'labels.setPlacement': {
    description:
      'Place visible value labels inside or outside marks. Adaptive chooses the placement automatically.',
    input: {
      type: 'object',
      properties: { placement: { type: 'string', enum: ['adaptive', 'inside', 'outside'] } },
      required: ['placement'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ placement: 'inside' }, { placement: 'adaptive' }],
      rejected: [{ placement: true }, {}],
    },
  },
};
