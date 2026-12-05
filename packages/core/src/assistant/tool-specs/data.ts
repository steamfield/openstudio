/** Describes source column metadata and the Data step's filter and summary. */
import { PERIOD_UNITS } from '../../recipe/summarize';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const text: JsonSchema = { type: 'string' };
const datePatterns = [
  'YYYY',
  'YYYY-MM',
  'MM/YYYY',
  'MMM YYYY',
  'MMMM YYYY',
  'YYYY Qq',
  'Qq YYYY',
  'YYYY-Qq',
  'ISO',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD.MM.YYYY',
  'D MMM YYYY',
  'MMM D, YYYY',
];
const numberFormat: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    decimal: {
      type: 'string',
      enum: ['.', ','],
      description: 'The decimal mark in the source text.',
    },
    group: {
      type: 'string',
      enum: ['', ',', '.', ' ', "'"],
      description: 'The thousands separator; empty means none.',
    },
    prefix: { ...text, description: 'Text before the number; empty means none.' },
    suffix: {
      ...text,
      description:
        'Text after the number; % stores percentages on a 0 to 100 scale, and empty means none.',
    },
    parensNegative: { type: 'boolean', description: 'Whether parentheses mark a negative number.' },
  },
  required: ['decimal', 'group', 'prefix', 'suffix', 'parensNegative'],
};
const formats: JsonSchema = {
  type: 'object',
  oneOf: [
    { properties: { type: { const: 'text' } }, required: ['type'], additionalProperties: false },
    {
      properties: { type: { const: 'number' }, number: numberFormat },
      required: ['type', 'number'],
      additionalProperties: false,
    },
    {
      properties: {
        type: { const: 'date' },
        date: {
          type: 'string',
          enum: datePatterns,
          description: 'The source date pattern; ISO accepts ISO dates and timestamps.',
        },
      },
      required: ['type', 'date'],
      additionalProperties: false,
    },
  ],
};

const formatDescription = `Format shapes: {type:'text'}; {type:'number', number:{decimal:'.'|',', group:''|','|'.'|' '|"'", prefix:string, suffix:string, parensNegative:boolean}} with all five number fields required; {type:'date', date: one of ${datePatterns.join(', ')}}; format.type must equal type.`;

/** Assistant tool specifications for exposed data operations. */
export const dataToolSpecs: ToolSpecs = {
  'data.setColumnType': {
    description: `Read a source column as text, number or date; omit format for strict reading, a % suffix stores percentages on a 0 to 100 scale, and unreadable defaults to refuse while empty replaces unreadable values with null. ${formatDescription}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        column: { ...text, description: 'The editable source column name.' },
        type: {
          type: 'string',
          enum: ['text', 'number', 'date'],
          description: 'The new reading type; any supplied format.type must match it.',
        },
        format: { ...formats, description: formatDescription },
        unreadable: {
          type: 'string',
          enum: ['refuse', 'empty'],
          description:
            'refuse (default) stops on an unreadable value; empty replaces it with null.',
        },
      },
      required: ['column', 'type'],
      oneOf: ['text', 'number', 'date'].map((type) => ({
        properties: {
          type: { const: type },
          format: { type: 'object', properties: { type: { const: type } } },
        },
        required: ['type'],
      })),
    },
    examples: {
      accepted: [
        { column: 'Rate', type: 'number' },
        {
          column: 'Date',
          type: 'date',
          format: { type: 'date', date: 'DD/MM/YYYY' },
          unreadable: 'empty',
        },
      ],
      rejected: [{ column: 'Rate', type: 7 }, { type: 'text' }],
    },
  },
  'data.setFilter': {
    description:
      'Set the Data step’s single equality filter against stored canonical text, such as 1234.5 for a number or 2020-03 for a date; an empty value matches missing or empty cells. Use recipe.setFilter for comparisons or several conditions, with values in the column’s display format.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { column: text, value: text },
      required: ['column', 'value'],
    },
    examples: {
      accepted: [
        { column: 'Region', value: 'North' },
        { column: 'Region', value: '' },
      ],
      rejected: [{ column: 'Region', value: 1 }, { column: 'Region' }],
    },
  },
  'data.clearFilter': {
    description:
      'Remove the filter displayed in the Data step, preserving other preparation. Pass an empty object.',
    input: { type: 'object', properties: {}, required: [], additionalProperties: false },
    examples: { accepted: [{}, {}], rejected: [null, []], parseAccepts: [{ column: 'Region' }] },
  },
  'data.setSummary': {
    description:
      'Summarize rows using sum, mean, min, max or count, with at least one available groupby column and no repeats. For operations other than count, field must be an available column outside groupby; count counts rows and still requires a field string, which may be empty. Period groups a date field in groupby by calendar time.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        groupby: {
          type: 'array',
          minItems: 1,
          items: text,
          description: 'At least one available grouping column, with no repeats.',
        },
        field: text,
        op: { type: 'string', enum: ['sum', 'mean', 'min', 'max', 'count'] },
        period: {
          type: 'object',
          additionalProperties: false,
          description: 'Group a date field in groupby by its UTC calendar period.',
          properties: {
            field: text,
            unit: { type: 'string', enum: PERIOD_UNITS },
          },
          required: ['field', 'unit'],
        },
      },
      required: ['groupby', 'field', 'op'],
    },
    examples: {
      accepted: [
        { groupby: ['Region'], field: 'Rate', op: 'mean' },
        {
          groupby: ['Date'],
          field: 'Rate',
          op: 'mean',
          period: { field: 'Date', unit: 'quarter' },
        },
        { groupby: ['Region'], field: '', op: 'count' },
      ],
      rejected: [
        { groupby: 'Region', field: 'Rate', op: 'mean' },
        { groupby: [], op: 'count' },
        { groupby: ['Date'], field: 'Rate', op: 'mean', period: { field: 'Date', unit: 'decade' } },
      ],
      parseAccepts: [{ groupby: [], field: '', op: 'count' }],
    },
  },
  'data.clearSummary': {
    description:
      'Remove the summary displayed in the Data step, preserving other preparation. Pass an empty object.',
    input: { type: 'object', properties: {}, required: [], additionalProperties: false },
    examples: { accepted: [{}, {}], rejected: [null, []], parseAccepts: [{ field: 'Rate' }] },
  },
  'data.renameColumn': {
    description:
      'Rename a source column and update its references throughout the chart. The new name is trimmed and must be nonempty and available.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { column: text, name: text },
      required: ['column', 'name'],
    },
    examples: {
      accepted: [
        { column: 'Rate', name: 'Rate (%)' },
        { column: 'Year', name: ' Year recorded ' },
      ],
      rejected: [{ column: 'Rate', name: null }, { name: 'Rate (%)' }],
    },
  },
  'data.setColumnHidden': {
    description:
      'Hide a source column from the chart and readers when hidden is true, or show it when false; hidden columns remain in the source. A column read by the chart, a Columns-owned step or any stack cannot be hidden.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { column: text, hidden: { type: 'boolean' } },
      required: ['column', 'hidden'],
    },
    examples: {
      accepted: [
        { column: 'Internal note', hidden: true },
        { column: 'Rate', hidden: false },
      ],
      rejected: [{ column: 'Rate', hidden: 'false' }, { column: 'Rate' }],
    },
  },
};
