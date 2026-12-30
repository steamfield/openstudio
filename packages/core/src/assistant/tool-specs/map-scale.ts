/** Describes the map color scale (continuous or stepped, classes, breaks, midpoint) for the assistant. */
import type { JsonSchema, ToolSpecs } from '../json-schema';

const midpoint: JsonSchema = {
  type: 'number',
  description: 'The value a diverging palette is centered on; needs a diverging palette.',
};
const classes: JsonSchema = { type: 'integer', minimum: 2, maximum: 9 };
const breaks: JsonSchema = {
  type: 'array',
  items: { type: 'number' },
  minItems: 2,
  maxItems: 8,
};

/** Assistant tool specifications for the map color scale operation. */
export const mapScaleToolSpecs: ToolSpecs = {
  'map.setColorScale': {
    description:
      'Color a numeric map measure on a continuous gradient, or in stepped classes: equal or quantile steps with 2 to 9 classes, or 2 to 8 custom ascending breaks. Use stepped alone to restore the previous steps for this measure or start with five equal counts. A midpoint centers a diverging palette on a continuous scale or quantile steps; equal ranges and custom breaks refuse it.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mode: { type: 'string', enum: ['continuous', 'stepped'] },
        method: { type: 'string', enum: ['equal', 'quantile', 'custom'] },
        classes,
        breaks,
        midpoint,
      },
      required: ['mode'],
      anyOf: [
        { properties: { mode: { const: 'stepped' } }, additionalProperties: false },
        {
          properties: { mode: { const: 'continuous' }, midpoint },
          additionalProperties: false,
        },
        {
          properties: { mode: { const: 'stepped' }, method: { const: 'equal' }, classes },
          required: ['method', 'classes'],
          additionalProperties: false,
        },
        {
          properties: {
            mode: { const: 'stepped' },
            method: { const: 'quantile' },
            classes,
            midpoint,
          },
          required: ['method', 'classes'],
          additionalProperties: false,
        },
        {
          properties: { mode: { const: 'stepped' }, method: { const: 'custom' }, breaks },
          required: ['method', 'breaks'],
          additionalProperties: false,
        },
      ],
    },
    examples: {
      accepted: [
        { mode: 'stepped', method: 'quantile', classes: 5, midpoint: 0 },
        { mode: 'continuous' },
        { mode: 'stepped', method: 'custom', breaks: [10, 20, 30] },
      ],
      rejected: [
        { mode: 'stepped', method: 'equal', classes: 10 },
        { mode: 'stepped', method: 'custom', breaks: [4] },
        { mode: 'continuous', classes: 5 },
        { mode: 'stepped', method: 'custom', breaks: [3, 4], midpoint: 3 },
        { mode: 'stepped', method: 'equal', classes: 5, midpoint: 0 },
        { mode: 'stepped', method: 'custom', breaks: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      ],
    },
  },
};
