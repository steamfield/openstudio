/** Describes row filters, sorting, stacking and recipe step order. */
import { TRANSFORM_SHAPES } from '../compute-schema';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const text: JsonSchema = { type: 'string' };
const names: JsonSchema = { type: 'array', items: text };
const stepId: JsonSchema = {
  ...text,
  description:
    'A step id from the recipe list in the context; omit to add a new step when supported.',
};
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
      properties: { column: text, op: { const: 'oneOf' }, values: { ...names, minItems: 1 } },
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
  'recipe.derive': {
    description:
      'Save one calculate, window, joinaggregate, bin or downsample transform at the recipe end, or edit it by id. Outputs need new names. Frames count rows: a 12-row mean over monthly data with gaps is not a 12-month mean. Downsample points counts per series; y names the value column.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: stepId,
        transform: {
          type: 'object',
          oneOf: [
            { ...TRANSFORM_SHAPES.calculate, additionalProperties: false },
            { ...TRANSFORM_SHAPES.window, additionalProperties: false },
            { ...TRANSFORM_SHAPES.joinaggregate, additionalProperties: false },
            { ...TRANSFORM_SHAPES.bin, additionalProperties: false },
            { ...TRANSFORM_SHAPES.downsample, additionalProperties: false },
          ],
        },
      },
      required: ['transform'],
    },
    examples: {
      accepted: [
        { transform: { calculate: { op: '/', field: 'Rate', value: 100 }, as: 'Ratio' } },
        { id: 'step-1', transform: { downsample: { points: 250, x: 'Date', y: 'Rate' } } },
      ],
      rejected: [
        { transform: { calculate: 7 } },
        { id: 'step-1' },
        {
          transform: {
            calculate: { op: '/', field: 'Rate', value: 100 },
            as: 'Ratio',
            filter: { field: 'Rate', gt: 1 },
          },
        },
        {
          transform: {
            calculate: { op: '/', field: 'Rate', value: 100 },
            as: 'Ratio',
            fold: ['Rate'],
          },
        },
        {
          transform: { aggregate: [{ op: 'mean', field: 'Rate', as: 'Mean' }], groupby: ['Date'] },
        },
        { transform: { fold: ['Rate'] } },
      ],
    },
  },
  'recipe.setFilter': {
    description:
      'Add a filter or edit one using a step id from the recipe list in the context, matching all or any of 1 to 10 conditions; values use the column’s display format, such as 1.234,5 for a decimal-comma column, unlike data.setFilter’s canonical text. equals/notEquals/gt/gte/lt/lte take value, oneOf takes a nonempty values list, isEmpty/isNotEmpty take neither; empty equality matches empty cells, but gt/gte/lt/lte with an empty value are refused.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: stepId,
        match: {
          type: 'string',
          enum: ['all', 'any'],
          description:
            'all keeps rows matching every condition; any keeps rows matching at least one.',
        },
        conditions: { type: 'array', minItems: 1, maxItems: 10, items: condition },
      },
      required: ['match', 'conditions'],
    },
    examples: {
      accepted: [
        { match: 'all', conditions: [{ column: 'Rate', op: 'gte', value: '10' }] },
        {
          id: 'b28a11c1-eae5-41bc-a17a-a3be245b6011',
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
        { match: 'any', conditions: [{ column: 'Region', op: 'oneOf', values: [] }] },
      ],
    },
  },
  'recipe.clearFilter': {
    description:
      'Remove the filter using a step id from the recipe list in the context. Steps managed by Columns cannot be removed here.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { id: stepId },
      required: ['id'],
    },
    examples: {
      accepted: [
        { id: 'b28a11c1-eae5-41bc-a17a-a3be245b6011' },
        { id: '86ba5c19-b431-4c49-bfb5-5143c65a499f' },
      ],
      rejected: [{ id: 1 }, {}],
    },
  },
  'recipe.setSort': {
    description:
      'Sort prepared rows by ordered column and direction keys; an empty by list removes the sort step. Each key’s column must exist where the sort lands, after a summary when sorting its output columns.',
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
      'Remove a recipe step using a step id from the recipe list in the context and prepare the rows again. Steps managed by Columns cannot be removed here.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { id: stepId },
      required: ['id'],
    },
    examples: {
      accepted: [
        { id: '9eb872f3-0855-40af-a1ef-ddf5aa8c5c8b' },
        { id: '46116db2-e829-43cf-b360-cbcc6fc3bdef' },
      ],
      rejected: [{ id: false }, {}],
    },
  },
  'recipe.moveStep': {
    description:
      'Move a recipe step using a step id from the recipe list in the context to the zero-based index to and prepare the rows again. The index must be a nonnegative whole number within the recipe, and Columns-managed steps cannot be moved.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: stepId,
        to: {
          type: 'integer',
          minimum: 0,
          description:
            'The destination’s zero-based index in the recipe list; it must be within the recipe.',
        },
      },
      required: ['id', 'to'],
    },
    examples: {
      accepted: [
        { id: 'b28a11c1-eae5-41bc-a17a-a3be245b6011', to: 0 },
        { id: '46116db2-e829-43cf-b360-cbcc6fc3bdef', to: 2 },
      ],
      rejected: [{ id: 'b28a11c1-eae5-41bc-a17a-a3be245b6011', to: '0' }, { to: 1 }],
      parseAccepts: [{ id: 'b28a11c1-eae5-41bc-a17a-a3be245b6011', to: 0.5 }],
    },
  },
  'recipe.stack': {
    description:
      'Fold at least two same-type columns into key and value output columns, optionally editing a stack using a step id from the recipe list in the context; output names are trimmed and must be distinct, nonempty and available. Use columns.set to assign a chart’s series.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: stepId,
        columns: { ...names, minItems: 2 },
        key: text,
        value: text,
      },
      required: ['columns', 'key', 'value'],
    },
    examples: {
      accepted: [
        { columns: ['A', 'B'], key: 'Series', value: 'Value' },
        {
          id: 'cd33ee59-f6d2-4f1a-86db-1d827ef54353',
          columns: ['C', 'D'],
          key: 'Category',
          value: 'Amount',
        },
      ],
      rejected: [
        { columns: 'A', key: 'Series', value: 'Value' },
        { columns: ['A', 'B'], value: 'Value' },
      ],
      parseAccepts: [
        { columns: ['A', 'B'], key: 'Series', value: 'Value', owner: 'columns' },
        { columns: ['A'], key: 'Series', value: 'Value' },
      ],
    },
  },
};
