/** Describes source column metadata and the Data step's filter and summary. */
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
    decimal: { type: 'string', enum: ['.', ','] },
    group: { type: 'string', enum: ['', ',', '.', ' ', "'"] },
    prefix: text,
    suffix: text,
    parensNegative: { type: 'boolean' },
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
      properties: { type: { const: 'date' }, date: { type: 'string', enum: datePatterns } },
      required: ['type', 'date'],
      additionalProperties: false,
    },
  ],
};

/** Assistant tool specifications for exposed data operations. */
export const dataToolSpecs: ToolSpecs = {
  'data.setColumnType': {
    description:
      'Read a source column as text, number or date, optionally in a matching format (a % suffix stores percentages on a 0 to 100 scale). Omit format for strict reading; unreadable defaults to refuse, while empty replaces unreadable values with null.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        column: text,
        type: { type: 'string', enum: ['text', 'number', 'date'] },
        format: formats,
        unreadable: { type: 'string', enum: ['refuse', 'empty'] },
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
      'Keep rows whose source column equals value as text. An empty value matches missing or empty cells.',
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
      'Summarize rows by the groupby columns using sum, mean, min, max or count. An empty groupby list summarizes all rows together; count counts rows and still requires a field string.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        groupby: { type: 'array', items: text },
        field: text,
        op: { type: 'string', enum: ['sum', 'mean', 'min', 'max', 'count'] },
      },
      required: ['groupby', 'field', 'op'],
    },
    examples: {
      accepted: [
        { groupby: ['Region'], field: 'Rate', op: 'mean' },
        { groupby: [], field: '', op: 'count' },
      ],
      rejected: [
        { groupby: 'Region', field: 'Rate', op: 'mean' },
        { groupby: [], op: 'count' },
      ],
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
      'Hide a source column from the chart and readers when hidden is true, or show it when false. Hidden columns remain in the source.',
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
