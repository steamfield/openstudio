/** Describes Cartesian axis edits available to the assistant. */
import type { JsonSchema, ToolSpecs } from '../json-schema';

const axis: JsonSchema = { type: 'string', enum: ['x', 'y'] };
const text: JsonSchema = { type: 'string' };
const automaticNumber: JsonSchema = { type: ['number', 'null'] };

/** Assistant tool specifications for axis operations. */
export const axisToolSpecs: ToolSpecs = {
  'axis.setAffixes': {
    description:
      'Add a prefix and suffix to axis tick labels, such as a currency symbol or unit; an empty string clears that affix. The axis must be shown.',
    input: {
      type: 'object',
      properties: { axis, prefix: text, suffix: text },
      required: ['axis', 'prefix', 'suffix'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'y', prefix: '$', suffix: ' million' },
        { axis: 'x', prefix: '', suffix: '' },
      ],
      rejected: [
        { axis: 'x', prefix: 1, suffix: '' },
        { axis: 'x', prefix: '' },
      ],
    },
  },
  'axis.setField': {
    description:
      'Assign a data column to the horizontal (x) or vertical (y) axis. Supply the column name; an empty name does not clear the axis.',
    input: {
      type: 'object',
      properties: { axis, field: text },
      required: ['axis', 'field'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'x', field: 'Year' },
        { axis: 'y', field: 'Revenue' },
      ],
      rejected: [{ axis: 'x', field: false }, { field: 'Revenue' }],
    },
  },
  'axis.setFormat': {
    description:
      'Set an axis number format (such as ,.1f) or date format (such as %b %Y). An empty string restores automatic formatting; the format must suit the axis data type.',
    input: {
      type: 'object',
      properties: { axis, format: text },
      required: ['axis', 'format'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'y', format: ',.1f' },
        { axis: 'x', format: '' },
        { axis: 'x', format: '%b %Y' },
      ],
      rejected: [{ axis: 'x', format: null }, { axis: 'y' }],
    },
  },
  'axis.setGrid': {
    description:
      'Show or hide axis gridlines with on or off, or use auto to restore the chart default. The axis must be shown.',
    input: {
      type: 'object',
      properties: { axis, choice: { type: 'string', enum: ['auto', 'on', 'off'] } },
      required: ['axis', 'choice'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'x', choice: 'off' },
        { axis: 'y', choice: 'auto' },
      ],
      rejected: [{ axis: 'x', choice: true }, { choice: 'on' }],
    },
  },
  'axis.setIntervalEndpoint': {
    description:
      'Choose the data column for the second endpoint of a horizontal interval chart. Use axis x and a column name; an empty name does not remove the endpoint.',
    input: {
      type: 'object',
      properties: { axis: { type: 'string', enum: ['x'] }, field: text },
      required: ['axis', 'field'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'x', field: 'Upper' },
        { axis: 'x', field: 'End' },
      ],
      rejected: [{ axis: 'x', field: [] }, { axis: 'x' }],
      parseAccepts: [{ axis: 'y', field: 'Upper' }],
    },
  },
  'axis.setRange': {
    description:
      'Set a numeric axis minimum and maximum in the data column’s units, with min strictly below max when both are numbers. Set either bound to null to choose it automatically.',
    input: {
      type: 'object',
      properties: { axis, min: automaticNumber, max: automaticNumber },
      required: ['axis', 'min', 'max'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'y', min: 0, max: 100 },
        { axis: 'x', min: null, max: null },
        { axis: 'y', min: -10, max: null },
      ],
      rejected: [
        { axis: 'y', min: '0', max: 100 },
        { axis: 'y', min: 0 },
      ],
    },
  },
  'axis.setScaleType': {
    description:
      'Choose a linear or logarithmic numeric axis scale. Log scales require positive data and positive authored bounds.',
    input: {
      type: 'object',
      properties: { axis, type: { type: 'string', enum: ['linear', 'log'] } },
      required: ['axis', 'type'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'y', type: 'log' },
        { axis: 'x', type: 'linear' },
      ],
      rejected: [{ axis: 'y', type: 2 }, { axis: 'x' }],
    },
  },
  'axis.setShown': {
    description:
      'Use shown:false to hide the selected axis, and call shown:true only to bring back a hidden axis. On a visible axis, shown:true clears its title, format, ticks, grid and affixes.',
    input: {
      type: 'object',
      properties: { axis, shown: { type: 'boolean' } },
      required: ['axis', 'shown'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'x', shown: false },
        { axis: 'y', shown: true },
      ],
      rejected: [{ axis: 'x', shown: 'false' }, { axis: 'y' }],
    },
  },
  'axis.setTickCount': {
    description:
      'Request approximately count ticks, a whole number of at least 2, replacing any tick step; use null for automatic ticks. The axis must be shown.',
    input: {
      type: 'object',
      properties: { axis, count: { type: ['integer', 'null'], minimum: 2 } },
      required: ['axis', 'count'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'x', count: 2 },
        { axis: 'y', count: null },
      ],
      rejected: [
        { axis: 'x', count: '5' },
        { axis: 'y' },
        { axis: 'x', count: 1 },
        { axis: 'y', count: 2.5 },
      ],
    },
  },
  'axis.setTickStep': {
    description:
      'Space numeric axis ticks by a positive step in the data column’s units, replacing any tick count; use null for automatic spacing. The axis must be shown.',
    input: {
      type: 'object',
      properties: {
        axis,
        step: {
          type: ['number', 'null'],
          exclusiveMinimum: 0,
          description: 'Tick step greater than 0, or null for automatic.',
        },
      },
      required: ['axis', 'step'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'y', step: 0.5 },
        { axis: 'x', step: null },
      ],
      rejected: [{ axis: 'x', step: false }, { axis: 'y' }, { axis: 'x', step: 0 }],
    },
  },
  'axis.setTitle': {
    description:
      'Set the selected axis title, including any unit readers need. An empty string clears the title.',
    input: {
      type: 'object',
      properties: { axis, title: text },
      required: ['axis', 'title'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'y', title: 'Revenue ($)' },
        { axis: 'x', title: '' },
      ],
      rejected: [{ axis: 'x', title: 42 }, { axis: 'y' }],
    },
  },
  'axis.setZeroBaseline': {
    description:
      'Use the string "auto" for the chart default, "true" to include zero or "false" to fit observations. For bars, columns and areas, keep "auto" or "true" so lengths start at zero. Use "false" for these marks only if the author explicitly requests a nonzero baseline. Lines and points may fit observations.',
    input: {
      type: 'object',
      properties: { axis, choice: { type: 'string', enum: ['auto', 'true', 'false'] } },
      required: ['axis', 'choice'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'y', choice: 'true' },
        { axis: 'x', choice: 'auto' },
        { axis: 'y', choice: 'false' },
      ],
      rejected: [{ axis: 'x', choice: true }, { axis: 'y' }],
    },
  },
  'axis.swap': {
    description:
      'Exchange the horizontal and vertical axis channels, including their settings and sort references. Pass an empty object.',
    input: { type: 'object', properties: {}, additionalProperties: false },
    examples: {
      accepted: [{}, {}],
      rejected: [],
      parseAccepts: [{ axis: 'x' }, { swap: true }],
    },
  },
};
