/** Describes category ordering available to the assistant. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for sorting operations. */
export const sortingToolSpecs: ToolSpecs = {
  'sorting.setOrder': {
    description:
      'Sort an axis holding a category field with no fixed domain: data uses source row order, value uses the other axis’s value, and name uses category names. Manual sorting requires order listing every category exactly once; descending is allowed only for value or name.',
    input: {
      type: 'object',
      properties: {
        axis: { type: 'string', enum: ['x', 'y'] },
        by: { type: 'string', enum: ['data', 'value', 'name', 'manual'] },
        descending: { type: 'boolean' },
        order: { type: 'array', items: { type: 'string' } },
      },
      required: ['axis', 'by', 'descending'],
      anyOf: [
        { properties: { by: { const: 'data' }, descending: { const: false } } },
        {
          properties: {
            by: { const: 'manual' },
            descending: { const: false },
            order: { type: 'array', items: { type: 'string' }, minItems: 1 },
          },
          required: ['order'],
        },
        { properties: { by: { enum: ['value', 'name'] } } },
      ],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'x', by: 'manual', descending: false, order: ['Acme', 'Other'] },
        { axis: 'y', by: 'value', descending: true },
        { axis: 'x', by: 'data', descending: false },
      ],
      rejected: [
        { axis: 'x', by: 'manual', descending: false, order: 'Acme' },
        { axis: 'x', by: 'value' },
        { axis: 'y', by: 'data', descending: true },
      ],
      parseAccepts: [
        { axis: 'x', by: 'name', descending: false, order: 123 },
        { axis: 'x', by: 'manual', descending: false },
        { axis: 'x', by: 'manual', descending: false, order: [] },
      ],
    },
  },
};
