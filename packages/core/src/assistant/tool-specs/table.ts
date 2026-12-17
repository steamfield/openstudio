/** Describes table reading controls, default sorting and shown fields. */
import type { ToolSpecs } from '../json-schema';

import { columnTargetProperties } from './table-column';

const TABLE_ONLY = 'Applies to tables only.';

/** Assistant tool specifications for table operations. */
export const tableToolSpecs: ToolSpecs = {
  'table.setSearch': {
    description: `Show table search when search is true, or hide it when false. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { search: { type: 'boolean' } },
      required: ['search'],
    },
    examples: {
      accepted: [{ search: true }, { search: false }],
      rejected: [{ search: 'true' }, {}],
    },
  },
  'table.setRowsPerPage': {
    description: `Set the number of table rows per page as a whole number; zero disables pagination and shows all rows. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        rowsPerPage: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      },
      required: ['rowsPerPage'],
    },
    examples: {
      accepted: [{ rowsPerPage: 25 }, { rowsPerPage: 0 }],
      rejected: [{ rowsPerPage: '25' }, {}],
    },
  },
  'table.setPhoneLayout': {
    description: `Choose the table’s phone layout: priority columns, row cards, or horizontal scrolling. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { layout: { type: 'string', enum: ['priority', 'cards', 'scroll'] } },
      required: ['layout'],
    },
    examples: {
      accepted: [{ layout: 'priority' }, { layout: 'cards' }],
      rejected: [{ layout: true }, {}],
    },
  },
  'table.setSort': {
    description: `Set the default table sort by a shown column’s data field key, not its heading; direction (asc or desc) is required when column is a field; set column to null to restore data order; direction is then ignored. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        column: {
          type: ['string', 'null'],
          description:
            'A shown data field key from the table settings’ columns[].key, not its label; null restores data order.',
        },
        direction: {
          type: 'string',
          enum: ['asc', 'desc'],
          description: 'Required when column is a field key; ignored when column is null.',
        },
      },
      required: ['column'],
      anyOf: [
        { properties: { column: { type: 'null' } }, required: ['column'] },
        {
          properties: { column: { type: 'string' }, direction: { type: 'string' } },
          required: ['column', 'direction'],
        },
      ],
    },
    examples: {
      accepted: [{ column: 'Rate', direction: 'desc' }, { column: null }],
      rejected: [{ column: 1 }, { column: 'Rate' }],
      parseAccepts: [{ column: null, direction: 1 }],
    },
  },
  'table.setStickyFirstColumn': {
    description: `Keep the first table column visible during horizontal scrolling when sticky is true, or let it scroll when false. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { sticky: { type: 'boolean' } },
      required: ['sticky'],
    },
    examples: {
      accepted: [{ sticky: true }, { sticky: false }],
      rejected: [{ sticky: 'true' }, {}],
    },
  },
  'table.setTotalRow': {
    description: `Show or hide totals across all pages of search results. With show true, use columns to choose the displayed numeric fields to sum. Omitting columns keeps the existing choice, which defaults to all summable columns and may include rates or identifiers. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        show: { type: 'boolean' },
        columns: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: false,
            properties: columnTargetProperties,
            required: ['ref'],
          },
        },
      },
      required: ['show'],
      anyOf: [
        { properties: { show: { const: true } } },
        { properties: { show: { const: false }, columns: { type: 'array', maxItems: 0 } } },
      ],
    },
    examples: {
      accepted: [
        { show: true },
        { show: false },
        { show: true, columns: [{ ref: 'column:Trips', columnIndex: 2 }] },
      ],
      rejected: [
        { show: 'true' },
        {},
        { show: true, columns: [] },
        { show: true, columns: [{ ref: 'axis:x' }] },
      ],
    },
  },
  'table.showColumn': {
    description: `Append a hidden data field to the table, restoring any kept column settings; the field must exist and must not already be shown. ${TABLE_ONLY}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { field: { type: 'string' } },
      required: ['field'],
    },
    examples: { accepted: [{ field: 'Rate' }, { field: 'Region' }], rejected: [{ field: [] }, {}] },
  },
};
