/** Describes the read-only computation tool and its accepted transform operations. */
import {
  AGGREGATES,
  ANALYTICS,
  RELATIVE_TIME_UNITS,
  TIME_UNITS,
  type TRANSFORM_KEYS,
} from '../recipe/transform-parse';
import type { JsonSchema } from './json-schema';

/** Parser vocabulary retained for callers of the schema module. */
export { AGGREGATES, ANALYTICS, ARITHMETIC, TIME_UNITS } from '../recipe/transform-parse';

const TEXT: JsonSchema = { type: 'string' };
const NAMES: JsonSchema = { type: 'array', items: TEXT };
const PAIR: JsonSchema = { ...NAMES, minItems: 2, maxItems: 2 };
const BOUND: JsonSchema = {
  anyOf: [
    { type: 'number' },
    { type: 'string', description: 'A valid ISO date or timestamp.' },
    {
      type: 'object',
      properties: {
        anchor: { type: 'string', enum: ['min', 'max'] },
        offset: { type: 'number' },
        unit: { type: 'string', enum: RELATIVE_TIME_UNITS },
      },
      required: ['anchor', 'offset', 'unit'],
    },
  ],
};

function predicateShape(child: JsonSchema): JsonSchema {
  return {
    type: 'object',
    description: `{"field":"year","gte":1990} or {"and":[{"field":"year","gte":1990},{"field":"state","equal":"Texas"}]}. Put exactly one comparison in the key with field, or combine predicates with and, or, not. Ordered comparisons and range accept finite numbers, ISO dates, or { anchor: min|max, offset, unit: ${RELATIVE_TIME_UNITS.join('|')} }.`,
    properties: {
      field: TEXT,
      equal: { description: 'Value to match, including text, numbers, booleans or null.' },
      lt: BOUND,
      lte: BOUND,
      gt: BOUND,
      gte: BOUND,
      range: { type: 'array', items: BOUND, minItems: 2, maxItems: 2 },
      oneOf: { type: 'array', items: {} },
      valid: {
        type: 'boolean',
        description: 'True keeps values other than null, missing or NaN; false keeps those values.',
      },
      and: { type: 'array', items: child },
      or: { type: 'array', items: child },
      not: child,
    },
  };
}

// Inline schemas cannot use recursive refs; describe one logical level below the root.
const FILTER = predicateShape(predicateShape({ type: 'object' }));
const SORT: JsonSchema = {
  type: 'object',
  properties: { field: TEXT, order: { enum: ['ascending', 'descending'] } },
  required: ['field'],
};
const SUMMARY: JsonSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: { op: { enum: AGGREGATES }, field: TEXT, as: TEXT },
    required: ['op', 'field', 'as'],
  },
};
/** Accepted computation transform shapes. */
export const TRANSFORM_SHAPES: Record<(typeof TRANSFORM_KEYS)[number], JsonSchema> = {
  filter: {
    type: 'object',
    properties: {
      filter: FILTER,
    },
    required: ['filter'],
  },
  calculate: {
    type: 'object',
    properties: {
      calculate: {
        oneOf: [
          {
            type: 'object',
            properties: { op: { enum: ['+', '-', '*', '/'] }, field: TEXT, field2: TEXT },
            required: ['op', 'field', 'field2'],
            additionalProperties: false,
          },
          {
            type: 'object',
            properties: {
              op: { enum: ['+', '-', '*', '/'] },
              field: TEXT,
              value: { type: 'number' },
            },
            required: ['op', 'field', 'value'],
            additionalProperties: false,
          },
          {
            type: 'object',
            properties: {
              op: { enum: ['abs', 'round', 'floor', 'ceil', 'log', 'sqrt'] },
              field: TEXT,
            },
            required: ['op', 'field'],
            additionalProperties: false,
          },
        ],
      },
      as: TEXT,
    },
    required: ['calculate', 'as'],
  },
  aggregate: {
    type: 'object',
    properties: { aggregate: SUMMARY, groupby: NAMES },
    required: ['aggregate', 'groupby'],
  },
  joinaggregate: {
    type: 'object',
    properties: { joinaggregate: SUMMARY, groupby: NAMES },
    required: ['joinaggregate'],
  },
  window: {
    type: 'object',
    properties: {
      window: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            op: { enum: ANALYTICS },
            field: TEXT,
            as: TEXT,
            offset: { type: 'integer', minimum: 0 },
          },
          required: ['op', 'field', 'as'],
        },
      },
      sort: { type: 'array', items: SORT },
      groupby: NAMES,
      frame: {
        type: 'array',
        items: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        minItems: 2,
        maxItems: 2,
        description:
          'Row offsets [start, end] for mean, sum, min, max, count; null is unbounded; omitted is [null, 0]. Frames count rows: a 12-row mean over monthly data with gaps is not a 12-month mean. Count counts rows in the frame.',
      },
    },
    required: [...Object.keys({ window: true }), 'sort'],
  },
  timeUnit: {
    type: 'object',
    properties: {
      timeUnit: { enum: TIME_UNITS },
      field: TEXT,
      as: TEXT,
      utc: { type: 'boolean', description: 'Reads dates as UTC.' },
      output: {
        enum: ['value', 'start'],
        description:
          'Start returns the period’s first date as YYYY-MM-DD; only with year, yearquarter, yearmonth, yearweek, yearmonthdate.',
      },
    },
    required: ['timeUnit', 'field', 'as'],
  },
  bin: {
    type: 'object',
    properties: {
      bin: {
        anyOf: [
          { const: true },
          {
            type: 'object',
            properties: {
              step: {
                type: 'number',
                exclusiveMinimum: 0,
                description: 'Bin width, greater than 0.',
              },
              maxbins: { type: 'integer', minimum: 1 },
              nice: { type: 'boolean' },
              extent: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
              scaleType: { enum: ['linear', 'log'] },
            },
          },
        ],
      },
      field: TEXT,
      as: { anyOf: [TEXT, PAIR] },
    },
    required: ['bin', 'field', 'as'],
  },
  fold: { type: 'object', properties: { fold: NAMES, as: PAIR }, required: ['fold'] },
  downsample: {
    type: 'object',
    properties: {
      downsample: {
        type: 'object',
        description:
          'Thins each series to points rows with LTTB, keeping whole rows and the first, last and peak points; writes no columns. Points counts per groupby series and per y field.',
        properties: {
          points: { type: 'integer', minimum: 3 },
          x: { type: 'string', minLength: 1, description: 'A number or ISO date column.' },
          y: {
            anyOf: [
              { type: 'string', minLength: 1 },
              { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
            ],
          },
          groupby: NAMES,
        },
        required: ['points', 'x', 'y'],
      },
    },
    required: ['downsample'],
  },
};

/** Tool descriptor for read-only transforms, sorting and projection. */
export const COMPUTE_TOOL: { name: 'compute_rows'; description: string; input: JsonSchema } = {
  name: 'compute_rows',
  description:
    'Compute summaries or derived values from the prepared chart rows without editing the project. Transforms run in order; sorting and projection follow. Returns at most 50 rows and 20 columns, with the full row total. For one overall figure use an empty groupby, even after a grouped question. timeUnit month is 0 to 11; day is the weekday, with 0 for Sunday.',
  input: {
    type: 'object',
    properties: {
      table: {
        enum: ['rows', 'points'],
        description: 'Prepared chart rows (default) or independent map point rows.',
      },
      transforms: { type: 'array', items: { oneOf: Object.values(TRANSFORM_SHAPES) } },
      sort: { type: 'array', items: { ...SORT, required: ['field', 'order'] } },
      columns: {
        ...NAMES,
        description:
          'Distinct column names in output order; omitted means all columns, capped at 20.',
      },
      limit: {
        type: 'integer',
        minimum: 1,
        description: 'Maximum rows to return, capped at 50; omitted means 50.',
      },
    },
    required: ['transforms'],
  },
};
