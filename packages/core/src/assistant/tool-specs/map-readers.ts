/** Describes what a map's readers see (tooltip columns, the size and color keys) for the assistant. */
import type { ToolSpecs } from '../json-schema';

/** Assistant tool specifications for the map reader operations. */
export const mapReaderToolSpecs: ToolSpecs = {
  'map.setTooltip': {
    description:
      'List the columns a reader sees, in order, when hovering a region or symbol on a choropleth or symbol map. An empty list restores the default tooltip. Region id is refused, and a shown column is included in the data readers can download.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        fields: {
          type: 'array',
          items: { type: 'string' },
          description: 'The columns in tooltip order, each named once.',
        },
      },
      required: ['fields'],
    },
    examples: {
      accepted: [{ fields: ['State', 'Rate'] }, { fields: [] }],
      rejected: [{}, { fields: 'State' }, { fields: [3] }],
    },
  },
  'map.setKeys': {
    description:
      'Show or hide a map’s keys. size: a symbol map’s size key (needs symbols sized by a column). color: the color key, a choropleth’s legend or a symbol map’s key for its color column. A symbol map with both keys shows or hides them together, so set both to the same value.',
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { size: { type: 'boolean' }, color: { type: 'boolean' } },
      anyOf: [
        { properties: { size: {} }, required: ['size'] },
        { properties: { color: {} }, required: ['color'] },
      ],
    },
    examples: {
      accepted: [{ color: false }, { size: true }, { size: false, color: false }],
      rejected: [{}, { size: 'yes' }, { color: 1 }],
    },
  },
};
