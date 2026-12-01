/** Describes category ordering available to the assistant. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for sorting operations. */
export const sortingToolSpecs: ToolSpecs = {
  'sorting.setOrder': {
    description:
      'Sort an axis by data, value, name or a manual category order, using descending only for value or name. The order array is used only for manual sorting and must list each category once; an omitted or empty array cannot sort nonempty categories.',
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
        { properties: { by: { enum: ['data', 'manual'] }, descending: { const: false } } },
        { properties: { by: { enum: ['value', 'name'] } } },
      ],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { axis: 'x', by: 'manual', descending: false, order: ['Acme', 'Other'] },
        { axis: 'y', by: 'value', descending: true },
        { axis: 'x', by: 'manual', descending: false },
        { axis: 'x', by: 'data', descending: false },
      ],
      rejected: [
        { axis: 'x', by: 'manual', descending: false, order: 'Acme' },
        { axis: 'x', by: 'value' },
        { axis: 'y', by: 'data', descending: true },
      ],
      parseAccepts: [{ axis: 'x', by: 'name', descending: false, order: 123 }],
    },
  },
};
