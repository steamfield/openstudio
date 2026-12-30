/** Describes a map's geography and how its places match regions, for the assistant. */
import { BUNDLED_GEOGRAPHY_IDS } from '../../geography/types';
import type { ToolSpecs } from '../json-schema';

const MATCHED_MAPS = 'Applies to maps that name a geography, such as a choropleth map.';

/** Assistant tool specifications for the map geography and match operations. */
export const mapMatchToolSpecs: ToolSpecs = {
  'map.setGeography': {
    description: `Change the boundary set the map draws, restoring hand matches and ignored places when you return to the same set and place columns. ${MATCHED_MAPS}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { id: { type: 'string', enum: [...BUNDLED_GEOGRAPHY_IDS] } },
      required: ['id'],
    },
    examples: {
      accepted: [{ id: 'us-states' }, { id: 'world-countries' }],
      rejected: [{ id: 'atlantis' }, {}],
    },
  },
  'map.setMatchColumns': {
    description: `Choose the visible column whose values name the map's places, or two columns (county, then state) for US counties. ${MATCHED_MAPS}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        columns: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 },
      },
      required: ['columns'],
    },
    examples: {
      accepted: [{ columns: ['State'] }, { columns: ['County', 'State'] }],
      rejected: [{ columns: [] }, { columns: 'State' }],
    },
  },
  'map.assignRegion': {
    description: `Match one place, written exactly as the match report shows it, to a region: featureId takes the region's id, or a name or code only that region has (a name several regions share is refused with their ids). This wins over automatic matching. ${MATCHED_MAPS}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: { place: { type: 'string' }, featureId: { type: 'string' } },
      required: ['place', 'featureId'],
    },
    examples: {
      accepted: [
        { place: 'Washington DC', featureId: '11' },
        { place: 'Pensylvania', featureId: 'Pennsylvania' },
      ],
      rejected: [{ place: 'Washington DC' }, { place: 'Washington DC', featureId: 11 }],
    },
  },
  'map.ignorePlace': {
    description: `Leave places off the map with ignored true, or put them back with false; places are written exactly as the match report shows them. ${MATCHED_MAPS}`,
    input: {
      type: 'object',
      additionalProperties: false,
      properties: {
        places: { type: 'array', items: { type: 'string' }, minItems: 1 },
        ignored: { type: 'boolean' },
      },
      required: ['places', 'ignored'],
    },
    examples: {
      accepted: [
        { places: ['Puerto Rico'], ignored: true },
        { places: ['Guam', 'Puerto Rico'], ignored: false },
      ],
      rejected: [
        { places: [], ignored: true },
        { places: 'Puerto Rico', ignored: true },
      ],
    },
  },
};
