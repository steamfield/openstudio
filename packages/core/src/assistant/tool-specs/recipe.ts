/** Describes row filters, sorting, stacking and recipe step order. */
import type { JsonSchema, ToolSpecs } from '../json-schema';

const text: JsonSchema = { type: 'string' };
const names: JsonSchema = { type: 'array', items: text };
const condition: JsonSchema = {
  type: 'object',
  oneOf: [
    {
      properties: {
        column: text,
        op: { type: 'string', enum: ['equals', 'notEquals', 'gt', 'gte', 'lt', 'lte'] },
        value: text,
      },
      required: ['column', 'op', 'value'],
      additionalProperties: false,
    },
    {
      properties: { column: text, op: { const: 'oneOf' }, values: names },
      required: ['column', 'op', 'values'],
      additionalProperties: false,
    },
    {
      properties: { column: text, op: { type: 'string', enum: ['isEmpty', 'isNotEmpty'] } },
      required: ['column', 'op'],
      additionalProperties: false,
    },
  ],
};

/** Assistant tool specifications for recipe operations. */
export const recipeToolSpecs: ToolSpecs = {
  'recipe.setFilter': {
    description:
      'Add a filter or edit the filter with id, matching all or any of 1 to 10 conditions. Values use the column’s reading format; empty equality matches empty cells, while oneOf requires at least one value when applied.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: text,
        match: { type: 'string', enum: ['all', 'any'] },
        conditions: { type: 'array', minItems: 1, maxItems: 10, items: condition },
      },
      required: ['match', 'conditions'],
    },
    examples: {
      accepted: [
        { match: 'all', conditions: [{ column: 'Rate', op: 'gte', value: '10' }] },
        {
          id: 'filter-1',
          match: 'any',
          conditions: [
            { column: 'Region', op: 'oneOf', values: ['North', 'South'] },
            { column: 'Region', op: 'isEmpty' },
          ],
        },
      ],
      rejected: [{ match: 'all', conditions: 'Rate' }, { conditions: [] }],
      parseAccepts: [
        { match: 'all', conditions: [{ column: 'Rate', op: 'isEmpty', value: 'ignored' }] },
      ],
    },
  },
  'recipe.clearFilter': {
    description:
      'Remove the filter step with the given id. Steps managed by Columns cannot be removed here.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { id: text },
      required: ['id'],
    },
    examples: { accepted: [{ id: 'filter-1' }, { id: 'filter-2' }], rejected: [{ id: 1 }, {}] },
  },
  'recipe.setSort': {
    description:
      'Sort prepared rows by an ordered list of column and direction keys. An empty by list removes the sort step.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        by: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              column: text,
              direction: { type: 'string', enum: ['ascending', 'descending'] },
            },
            required: ['column', 'direction'],
          },
        },
      },
      required: ['by'],
    },
    examples: {
      accepted: [{ by: [{ column: 'Rate', direction: 'descending' }] }, { by: [] }],
      rejected: [{ by: 'Rate' }, {}],
    },
  },
  'recipe.removeStep': {
    description:
      'Remove the recipe step with the given id and prepare the rows again. Steps managed by Columns cannot be removed here.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { id: text },
      required: ['id'],
    },
    examples: { accepted: [{ id: 'sort-1' }, { id: 'summary-1' }], rejected: [{ id: false }, {}] },
  },
  'recipe.moveStep': {
    description:
      'Move a recipe step to the zero-based index to and prepare the rows again. The index must be a whole number within the recipe when applied, and Columns-managed steps cannot be moved.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { id: text, to: { type: 'number' } },
      required: ['id', 'to'],
    },
    examples: {
      accepted: [
        { id: 'filter-1', to: 0 },
        { id: 'summary-1', to: 2 },
      ],
      rejected: [{ id: 'filter-1', to: '0' }, { to: 1 }],
    },
  },
  'recipe.stack': {
    description:
      'Fold at least two same-type columns into key and value output columns, optionally editing the stack with id. Names are trimmed; owner defaults to data, while columns updates the stack managed by Columns.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: text,
        columns: names,
        key: text,
        value: text,
        owner: { type: 'string', enum: ['data', 'columns'] },
      },
      required: ['columns', 'key', 'value'],
    },
    examples: {
      accepted: [
        { columns: ['A', 'B'], key: 'Series', value: 'Value' },
        { id: 'stack-1', columns: ['C', 'D'], key: 'Category', value: 'Amount', owner: 'data' },
      ],
      rejected: [
        { columns: 'A', key: 'Series', value: 'Value' },
        { columns: ['A', 'B'], value: 'Value' },
      ],
    },
  },
};
