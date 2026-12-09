/** Describes a symbol map's symbols (placement, size, radius, color, opacity, shape) for the assistant. */
import { SYMBOL_FIELDS, SYMBOL_PALETTES, SYMBOL_SHAPES } from '../../operations/map-symbols-input';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const radius: JsonSchema = {
  type: 'array',
  items: { type: 'number', minimum: 0, maximum: 60 },
  minItems: 2,
  maxItems: 2,
  description:
    'The smallest and largest symbol radius in px, [min, max], each 0 to 60 with min below max. Needs a sizeField. With min 0 (the default) a symbol’s area is proportional to its value; a min above 0 keeps small values visible, and areas are no longer proportional.',
};
const color: JsonSchema = {
  description:
    'Color the symbols: { field } by a column (a number column as a ramp, a text column by category), with an optional palette for a number column; "one" for every symbol in the theme color, which clears the column. No explicit color can be set.',
  anyOf: [
    { type: 'string', const: 'one' },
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
      'Change a symbol map’s symbols in one step; give at least one field. place: coordinates (latitude and longitude columns) or regions (the centers of the regions the place column matches). latitude, longitude: the number columns symbols are placed by; naming either places symbols by coordinates, and naming both the other way round swaps them. sizeField: a number column, or null for one size. opacity: 0.05 to 1. Refused on any other chart type.',
    input: {
      type: 'object',
      additionalProperties: false,
      anyOf: SYMBOL_FIELDS.map((field) => ({ properties: { [field]: {} }, required: [field] })),
      properties: {
        place: { type: 'string', enum: ['coordinates', 'regions'] },
        placeColumn: {
          type: 'string',
          description:
            'With place: regions, the column whose places the regions match. Without it the column is picked, and the call is refused when no column’s places match half the rows.',
        },
        latitude: { type: 'string', description: 'The number column holding each row’s latitude.' },
        longitude: {
          type: 'string',
          description: 'The number column holding each row’s longitude.',
        },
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
        { sizeField: 'Population', radius: [0, 20] },
        { sizeField: null, color: 'one', opacity: 0.85, shape: 'square' },
        { color: { field: 'Rate', palette: 'blue' } },
        { latitude: 'Y', longitude: 'X' },
      ],
      rejected: [
        {},
        { shape: 'star' },
        { radius: [-1, 20] },
        { radius: [20, 3, 1] },
        { opacity: 1.5 },
        { place: 'map' },
        { color: { fill: 'blue' } },
        { color: 'many' },
        { latitude: 41.9 },
      ],
    },
  },
};
