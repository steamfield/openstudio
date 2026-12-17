/** Describes edits to a table column selected by field and optional absolute index. */
import { CELL_VISUALIZATIONS } from '../../table/cell-fit';
import type { JsonSchema, ToolSpec, ToolSpecs } from '../json-schema';

const TABLE_ONLY = 'Applies to tables only.';
const text: JsonSchema = { type: 'string' };
const columnRef: JsonSchema = {
  description:
    'A column:field ref or its object form; field is the data key in the table settings’ columns[].key, not the displayed label.',
  anyOf: [
    { type: 'string', pattern: '^column:[\\s\\S]+$' },
    {
      type: 'object',
      additionalProperties: false,
      properties: { kind: { const: 'column' }, field: { type: 'string', minLength: 1 } },
      required: ['kind', 'field'],
    },
  ],
};
const position: JsonSchema = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
/** The same absolute index disambiguates a repeated field in every column operation. */
export const columnTargetProperties = {
  ref: columnRef,
  columnIndex: {
    ...position,
    description:
      'The zero-based absolute index in the table settings’ columns array, required when the field is shown more than once.',
  },
};
const target = { ref: 'column:Rate' };
const repeatedTarget = { ref: { kind: 'column', field: 'Rate' }, columnIndex: 1 };

function columnSpec(
  description: string,
  properties: Readonly<Record<string, JsonSchema>>,
  required: readonly string[],
  accepted: readonly unknown[],
  rejected: readonly unknown[],
): ToolSpec {
  return {
    description: `${description}; use a column:field ref or its object form, with field taken from the table settings’ columns[].key rather than the label; columnIndex is the zero-based absolute index required when that field is repeated. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ...columnTargetProperties,
        ...properties,
      },
      required: ['ref', ...required],
    },
    examples: { accepted, rejected },
  };
}

/** Assistant tool specifications for table-column operations. */
export const tableColumnToolSpecs: ToolSpecs = {
  'tableColumn.setHeading': columnSpec(
    'Set the displayed column heading, with empty text falling back to its field name',
    { heading: text },
    ['heading'],
    [
      { ...target, heading: 'Rate (%)' },
      { ...repeatedTarget, heading: '' },
    ],
    [{ ...target, heading: 1 }, { heading: 'Rate (%)' }],
  ),
  'tableColumn.setPriority': columnSpec(
    'Set phone priority to 1 (essential), 2 (supporting), or 3 (secondary)',
    { priority: { type: 'integer', enum: [1, 2, 3] } },
    ['priority'],
    [
      { ...target, priority: 1 },
      { ...repeatedTarget, priority: 3 },
    ],
    [{ ...target, priority: '1' }, { priority: 2 }],
  ),
  'tableColumn.setSortable': columnSpec(
    'Allow readers to sort by the column when sortable is true, or disable it when false',
    { sortable: { type: 'boolean' } },
    ['sortable'],
    [
      { ...target, sortable: true },
      { ...repeatedTarget, sortable: false },
    ],
    [{ ...target, sortable: 'true' }, { sortable: true }],
  ),
  'tableColumn.setFormat': columnSpec(
    'Set d3-format for numbers (,.1f, $,.0f, .0%) or d3 time-format for dates (%b %Y), or omit format for automatic formatting; text columns refuse explicit formats; A % number format multiplies by 100, while percent columns read by data.setColumnType are stored on a 0 to 100 scale',
    { format: text },
    [],
    [{ ...target, format: ',.1f' }, repeatedTarget],
    [{ ...target, format: 1 }, { format: '.1f' }],
  ),
  'tableColumn.setCellVisualization': columnSpec(
    'Draw cells as plain text, bars, a heatmap, delta chips, sparklines, images, flags or colored categories when the data supports it',
    { visualization: { type: 'string', enum: CELL_VISUALIZATIONS } },
    ['visualization'],
    [
      { ...target, visualization: 'bar' },
      { ...repeatedTarget, visualization: 'plain' },
    ],
    [{ ...target, visualization: true }, { visualization: 'bar' }],
  ),
  'tableColumn.moveEarlier': columnSpec(
    'Move a column one position earlier, keeping the first column in place',
    {},
    [],
    [target, repeatedTarget],
    [{ ref: 1 }, {}],
  ),
  'tableColumn.setAlign': columnSpec(
    'Align cells left, center or right, or use auto to follow the column type',
    { align: { type: 'string', enum: ['auto', 'left', 'center', 'right'] } },
    ['align'],
    [
      { ...target, align: 'right' },
      { ...repeatedTarget, align: 'auto' },
    ],
    [{ ...target, align: true }, { align: 'left' }],
  ),
  'tableColumn.setWidth': columnSpec(
    'Set column width to a whole number from 60 to 800 pixels, or null for automatic width',
    { width: { type: ['integer', 'null'], minimum: 60, maximum: 800 } },
    ['width'],
    [
      { ...target, width: 160 },
      { ...repeatedTarget, width: null },
    ],
    [{ ...target, width: '160' }, { width: 160 }],
  ),
  'tableColumn.move': columnSpec(
    'Move the column to the zero-based absolute index to, which must be within the table when applied',
    {
      to: {
        ...position,
        description:
          'The destination’s zero-based absolute index in the table settings’ columns array, which must exist.',
      },
    },
    ['to'],
    [
      { ...target, to: 0 },
      { ...repeatedTarget, to: 2 },
    ],
    [{ ...target, to: '0' }, { to: 0 }],
  ),
  'tableColumn.hide': columnSpec(
    'Hide the column while keeping its settings for later restoration; the only column or the only default-sort column cannot be hidden',
    {},
    [],
    [target, repeatedTarget],
    [{ ref: false }, {}],
  ),
};
