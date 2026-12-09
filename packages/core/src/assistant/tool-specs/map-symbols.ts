/** Describes a symbol map's symbols (placement, size, radius, color, opacity, shape) for the assistant. */
import { SYMBOL_FIELDS, SYMBOL_PALETTES, SYMBOL_SHAPES } from '../../operations/map-input';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const radius: JsonSchema = {
  type: 'array',
  items: { type: 'number', minimum: 1, maximum: 60 },
  minItems: 2,
  maxItems: 2,
  description:
    'The smallest and largest symbol radius in px, [min, max], each 1 to 60 with min below max. Needs a sizeField.',
};
const color: JsonSchema = {
  description:
    'Color the symbols: { field } by a column (a number column as a ramp, a text column by category), with an optional palette for a number column; { fill } for one color, which clears the column (the fill itself is the theme color, since OpenChart has no constant symbol color).',
  anyOf: [
    {
      type: 'object',
      properties: { fill: { type: 'string', minLength: 1 } },
      required: ['fill'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        field: { type: 'string' },
        palette: { type: 'string', enum: [...SYMBOL_PALETTES] },
      },
      required: ['field'],
      additionalProperties: false,
    },
  ],
};

/** Assistant tool specifications for the symbol map's symbols. */
export const mapSymbolsToolSpecs: ToolSpecs = {
  'map.setSymbols': {
    description:
      'Change a symbol map’s symbols in one step; give at least one field. place: coordinates (the Latitude and Longitude columns) or regions (the centers of the regions the place column matches). sizeField: a number column, or null for one size. opacity: 0.05 to 1. Refused on any other chart type.',
    input: {
      type: 'object',
      additionalProperties: false,
      anyOf: SYMBOL_FIELDS.map((field) => ({ properties: { [field]: {} }, required: [field] })),
      properties: {
        place: { type: 'string', enum: ['coordinates', 'regions'] },
        sizeField: {
          type: ['string', 'null'],
          description: 'The number column that sizes the symbols, or null to draw them one size.',
        },
        radius,
        color,
        opacity: { type: 'number', minimum: 0.05, maximum: 1 },
        shape: { type: 'string', enum: [...SYMBOL_SHAPES] },
      },
    },
    examples: {
      accepted: [
        { place: 'regions' },
        { sizeField: 'Population', radius: [3, 20] },
        { sizeField: null, color: { fill: '#2f6fdf' }, opacity: 0.85, shape: 'square' },
        { color: { field: 'Rate', palette: 'blue' } },
      ],
      rejected: [
        {},
        { shape: 'star' },
        { radius: [0, 20] },
        { radius: [20, 3, 1] },
        { opacity: 1.5 },
        { place: 'map' },
        { color: { fill: '#000', field: 'Rate' } },
      ],
    },
  },
};
