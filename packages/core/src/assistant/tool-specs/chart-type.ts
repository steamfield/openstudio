/** Describes gallery choices and automatic chart suggestions for the assistant. */
import { CHART_TYPES } from '../../chart-types/registry';
import { BUNDLED_GEOGRAPHY_IDS } from '../../geography/types';
import type { JsonSchema, ToolSpecs } from '../json-schema';

const roleGuide = CHART_TYPES.map(
  ({ id, roles }) => `${id}: ${roles.map((role) => role.id).join(', ') || 'none'}`,
).join('; ');

const columnNames: JsonSchema = { type: 'array', items: { type: 'string' } };

/** Assistant tool specifications for chart-type operations. */
export const chartTypeToolSpecs: ToolSpecs = {
  'chartType.choose': {
    description: `Choose a gallery chart type, optionally assigning source columns to its roles; omit assignment to choose columns automatically. Bar types draw horizontal bars; column types draw vertical columns. Roles by type: ${roleGuide}; the context's column roles show the current assignment.`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        type: { type: 'string', enum: CHART_TYPES.map(({ id }) => id) },
        geography: {
          type: 'string',
          enum: [...BUNDLED_GEOGRAPHY_IDS],
          description:
            'The boundary set a choropleth map matches its places to. Required for a choropleth map unless the chart already names one; ignored for every other type.',
        },
        coordinates: {
          type: 'object',
          additionalProperties: false,
          properties: { latitude: { type: 'string' }, longitude: { type: 'string' } },
          required: ['latitude', 'longitude'],
          description:
            'The number columns a symbol map places each row by, for a table whose columns are not named Latitude and Longitude (or Lat and Lon). Ignored for every other type.',
        },
        assignment: {
          type: 'object',
          additionalProperties: false,
          properties: {
            labels: columnNames,
            values: columnNames,
            end: columnNames,
            groupBy: columnNames,
            x: columnNames,
            y: columnNames,
            size: columnNames,
          },
        },
      },
      required: ['type'],
    },
    examples: {
      accepted: [
        { type: 'bar' },
        { type: 'point', assignment: { x: ['Year'], y: ['Rate'], size: [] } },
      ],
      rejected: [{ type: 1 }, {}, { type: 'symbolMap', coordinates: { latitude: 'Y' } }],
      parseAccepts: [{ type: 'map' }, { type: 'custom' }],
    },
  },
  'chartType.applyFirstSuggestion': {
    description:
      'Choose the first suggested gallery type that can represent the current data. Pass an empty object to let the tool choose the type and columns.',
    input: { type: 'object', additionalProperties: false, properties: {}, required: [] },
    examples: { accepted: [{}, {}], rejected: [null, []], parseAccepts: [{ ignored: true }] },
  },
};
