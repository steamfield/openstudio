/** Describes map join fields, measure styling and reader zoom available to the assistant. */
import { DIVERGING_PALETTES, SEQUENTIAL_PALETTES } from '@opendata-ai/openchart-core';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const text: JsonSchema = { type: 'string' };
const numberFormat: JsonSchema = {
  type: 'string',
  minLength: 1,
  pattern:
    '^(?:ordinal|compact|percent|currency|(?:(?:.)?[<>=^])?[+\\-( ]?[$#]?0?\\d*,?(?:\\.\\d+)?~?[a-zA-Z%]?)$',
  description:
    'A named or d3 number format without a literal suffix. Omit for automatic formatting; an empty string is invalid.',
};

/** Assistant tool specifications for map operations. */
export const mapToolSpecs: ToolSpecs = {
  'map.setFeatureIdentifier': {
    description:
      'Choose the geometry feature property used to match places to map data. Whitespace is trimmed; an empty idField keeps the existing identifier.',
    input: {
      type: 'object',
      properties: { idField: text },
      required: ['idField'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ idField: ' iso_a3 ' }, { idField: '' }],
      rejected: [{ idField: 3 }, {}],
    },
  },
  'map.setFormat': {
    description:
      'Set the numeric map measure’s display format using a named or d3 number format. Omit format to restore automatic formatting; an empty string is invalid.',
    input: {
      type: 'object',
      properties: { format: numberFormat },
      additionalProperties: false,
    },
    examples: {
      accepted: [{ format: ',.1f' }, {}, { format: 'currency' }],
      rejected: [{ format: 1 }, { format: null }, { format: '' }, { format: '!!!' }],
      parseAccepts: [{ format: '.1f kg' }],
    },
  },
  'map.setMeasure': {
    description:
      'Choose a visible numeric data column to color map features by value. Supply a column name; an empty name does not clear the measure.',
    input: {
      type: 'object',
      properties: { field: text },
      required: ['field'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ field: 'Population' }, { field: 'Rate' }],
      rejected: [{ field: false }, {}],
    },
  },
  'map.setPalette': {
    description:
      'Color the numeric map measure with a sequential or diverging palette. Omit scheme for automatic colors; an empty name is invalid.',
    input: {
      type: 'object',
      properties: {
        scheme: {
          type: 'string',
          enum: [...Object.keys(SEQUENTIAL_PALETTES), ...Object.keys(DIVERGING_PALETTES)],
        },
      },
      additionalProperties: false,
    },
    examples: {
      accepted: [{ scheme: 'blue' }, {}, { scheme: 'redBlue' }],
      rejected: [{ scheme: 1 }, { scheme: null }, { scheme: 'constructor' }, { scheme: '' }],
    },
  },
  'map.setPlaceIdentifier': {
    description:
      'Choose the visible data column whose values match geometry feature identifiers. Supply a column name; an empty name does not clear the join.',
    input: {
      type: 'object',
      properties: { field: text },
      required: ['field'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ field: 'Country' }, { field: 'ISO3' }],
      rejected: [{ field: [] }, {}],
    },
  },
  'map.setZoom': {
    description:
      'Allow readers to zoom and pan the map with zoom true, or disable both with false. Zoom is a boolean, not a magnification factor.',
    input: {
      type: 'object',
      properties: { zoom: { type: 'boolean' } },
      required: ['zoom'],
      additionalProperties: false,
    },
    examples: {
      accepted: [{ zoom: true }, { zoom: false }],
      rejected: [{ zoom: 2 }, {}],
    },
  },
};
