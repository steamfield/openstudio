/** Describes color fields, palettes and highlights available to the assistant. */
import { SEQUENTIAL_PALETTES, SUPPORTED_SCHEME_NAMES } from '@opendata-ai/openchart-core';
import type { JsonSchema, ToolSpecs } from '../json-schema';

/** A three- or six-digit hex color. */
export const hexColor: JsonSchema = {
  type: 'string',
  pattern: '^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$',
};
/** String reference to a named series or the blank category. */
export const seriesRef: JsonSchema = {
  type: 'string',
  pattern: '^series:[\\s\\S]*$',
  description: 'series:<name>; series: alone names the blank category',
};

/** Assistant tool specifications for color operations. */
export const colorsToolSpecs: ToolSpecs = {
  'colors.setByValue': {
    description:
      'Color bars by their numeric values using a sequential palette. A null scheme stops coloring by value.',
    input: {
      type: 'object',
      properties: {
        scheme: { type: ['string', 'null'], enum: [...Object.keys(SEQUENTIAL_PALETTES), null] },
      },
      required: ['scheme'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ scheme: 'blue' }, { scheme: null }],
      rejected: [{ scheme: 3 }, {}, { scheme: 'constructor' }],
    },
  },
  'colors.setField': {
    description:
      'Color categories by a named data column. An empty field removes the color grouping and uses one color.',
    input: {
      type: 'object',
      properties: { field: { type: 'string' } },
      required: ['field'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ field: 'Region' }, { field: '' }],
      rejected: [{ field: false }, {}],
    },
  },
  'colors.setHighlight': {
    description:
      'Highlight named categories or series and mute the others, even on a chart colored by value (replaces the value scale). For “highlight X in orange” pass values [“X”] and color #ff8800 together, without setting a color field first. To turn off highlight, pass empty values and omit color.',
    input: {
      type: 'object',
      properties: { values: { type: 'array', items: { type: 'string' } }, color: hexColor },
      anyOf: [
        { properties: { values: { type: 'array', minItems: 1 } } },
        { properties: { values: {} }, additionalProperties: false },
      ],
      required: ['values'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ values: ['Massachusetts'], color: '#ff8800' }, { values: [] }],
      rejected: [
        { values: 'Acme' },
        {},
        { values: [1] },
        { values: [], color: '#f80' },
        { values: ['Acme'], color: 'orange' },
      ],
    },
  },
  'colors.setHighlightColor': {
    description:
      'Set the highlight color using #RGB or #RRGGBB hex notation. Requires an active highlight (colors_setHighlight).',
    input: {
      type: 'object',
      properties: { color: hexColor },
      required: ['color'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ color: '#f80' }, { color: '#AABBCC' }],
      rejected: [{ color: 123 }, {}, { color: '' }, { color: 'red' }],
    },
  },
  'colors.setPalette': {
    description:
      'Apply a named chart color palette after setting a color column (colors_setField). A null scheme restores the theme palette.',
    input: {
      type: 'object',
      properties: { scheme: { type: ['string', 'null'], enum: [...SUPPORTED_SCHEME_NAMES, null] } },
      required: ['scheme'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ scheme: 'blue' }, { scheme: null }],
      rejected: [{ scheme: true }, {}, { scheme: 'not-a-palette' }],
    },
  },
  'colors.setSeriesColor': {
    description:
      'Set one series or category color using a series reference and #RGB or #RRGGBB hex notation. Use preserveOthers=true on one-color bars or columns to keep other colors in both themes, with null to reset that category.',
    input: {
      type: 'object',
      properties: {
        ref: seriesRef,
        color: { ...hexColor, type: ['string', 'null'] },
        preserveOthers: { type: 'boolean' },
      },
      anyOf: [
        { properties: { color: hexColor } },
        { properties: { preserveOthers: { const: true } }, required: ['preserveOthers'] },
      ],
      required: ['ref', 'color'],
      additionalProperties: false,
    },
    examples: {
      accepted: [
        { ref: 'series:Acme', color: '#abc' },
        { ref: 'series:', color: '#123456' },
        { ref: 'series:Acme', color: '#abc', preserveOthers: true },
        { ref: 'series:Acme', color: null, preserveOthers: true },
      ],
      rejected: [
        { ref: 'series:Acme', color: '#abc', preserveOthers: 'true' },
        { ref: 'series:Acme', color: null },
        { ref: 4, color: '#abc' },
        { color: '#abc' },
        { ref: 'axis:x', color: '#abc' },
      ],
      parseAccepts: [{ ref: { kind: 'series', name: '' }, color: '#123456' }],
    },
  },
  'colors.setSingleColor': {
    description:
      'Use one #RGB or #RRGGBB hex color only on charts with no series field. Use highlighting (colors_setHighlight) to emphasise one series.',
    input: {
      type: 'object',
      properties: { color: hexColor },
      required: ['color'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ color: '#09f' }, { color: '#FEDCBA' }],
      rejected: [{ color: false }, {}, { color: '#abcd' }],
    },
  },
};
