/**
 * The maps section's choropleth, made the way an author makes one: the state table pasted in,
 * Choropleth map chosen on US states (which matches the State column to the states), then the
 * title, description and linked source written. The build draws its still from this project and
 * the island draws it live, so the two can't drift apart.
 */
import { readPastedTable } from '../../../lib/studio-data';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
} from '../../../lib/studio-demo';
import { type LoadedGeography, withGeography } from '../../../lib/studio-map';
import { mapsCopy } from './maps-copy';
import {
  STATE_UNEMPLOYMENT,
  UNEMPLOYMENT_SOURCE,
  UNEMPLOYMENT_SOURCE_URL,
} from './state-unemployment';

/** The set the map is drawn on. */
export const MAP_GEOGRAPHY = 'us-states';

/** Thrown when core refuses a step of the map, naming the step and core's own reason. */
export class MapProjectError extends Error {
  override name = 'MapProjectError';
}

/** The table as an author would paste it: a header, then one line per state. */
function pastedText(): string {
  return ['State,Rate', ...STATE_UNEMPLOYMENT.map(({ State, Rate }) => `${State},${Rate}`)].join(
    '\n',
  );
}

/** The author's steps after pasting, in order. */
const STEPS: readonly OperationCall[] = [
  { name: 'chartType.choose', input: { type: 'choropleth', geography: MAP_GEOGRAPHY } },
  { name: 'map.setColorScale', input: { mode: 'stepped', method: 'quantile', classes: 5 } },
  { name: 'map.setFormat', input: { format: '.1f' } },
  { name: 'text.set', input: { key: 'title', text: mapsCopy.title } },
  { name: 'text.set', input: { key: 'subtitle', text: mapsCopy.subtitle } },
  { name: 'text.set', input: { key: 'source', text: UNEMPLOYMENT_SOURCE } },
  { name: 'text.setSourceLink', input: { href: UNEMPLOYMENT_SOURCE_URL } },
];

/**
 * The finished choropleth on `states`, the loaded US states.
 * @throws {MapProjectError} When the table does not read or core refuses a step.
 */
export function choroplethProject(states: LoadedGeography): StudioProject {
  const read = readPastedTable(pastedText());
  if (!read.ok) throw new MapProjectError(`The state table did not read: ${read.message}`);
  const context = withGeography(demoContext('maps'), states);
  return STEPS.reduce((project, call) => {
    const result = runOperation(project, call, context);
    if (!result.ok) throw new MapProjectError(`${call.name} refused the map: ${result.message}`);
    return result.project;
  }, read.project);
}
