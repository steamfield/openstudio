/**
 * The project the Color section tests start from: a US states table pasted as text and turned into
 * a choropleth by the real `chartType.choose` over the real loaded set, then any further steps
 * the case needs applied as the same operations the controls run.
 */
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';

/** The fifty states, alphabetical; Washington DC is left out so the quantiles fall between values. */
const STATES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'Florida',
  'Georgia',
  'Hawaii',
  'Idaho',
  'Illinois',
  'Indiana',
  'Iowa',
  'Kansas',
  'Kentucky',
  'Louisiana',
  'Maine',
  'Maryland',
  'Massachusetts',
  'Michigan',
  'Minnesota',
  'Mississippi',
  'Missouri',
  'Montana',
  'Nebraska',
  'Nevada',
  'New Hampshire',
  'New Jersey',
  'New Mexico',
  'New York',
  'North Carolina',
  'North Dakota',
  'Ohio',
  'Oklahoma',
  'Oregon',
  'Pennsylvania',
  'Rhode Island',
  'South Carolina',
  'South Dakota',
  'Tennessee',
  'Texas',
  'Utah',
  'Vermont',
  'Virginia',
  'Washington',
  'West Virginia',
  'Wisconsin',
  'Wyoming',
];

const ZONES = ['Zone A', 'Zone B', 'Zone C', 'Zone D'];

/**
 * Each state's rate: 1.8 for the first, 5.4 for the last, evenly between, to two decimals. The
 * median is 3.6, 30 values are below 4 and 20 at or above it, 17 are under 3 and 6 are 5 or more.
 */
const RATES = STATES.map((_, index) => Math.round((1.8 + (index * 3.6) / 49) * 100) / 100);

/** The table as pasted: places, their rates, a text zone and a share kept as text by one "--". */
function pastedTable(): string {
  const rows = STATES.map(
    (state, index) =>
      `${state},${RATES[index]},${ZONES[index % ZONES.length]},${index === 0 ? '--' : RATES[index]}`,
  );
  return ['State,Rate,Zone,Share', ...rows].join('\n');
}

/** An operation call the fixture applies after choosing the map, each of which must succeed. */
export type Step = OperationCall;

/**
 * The states choropleth over `table` (pasted text) with `steps` applied in order, as a user's
 * history would leave it. Its undo history is empty, so the first Undo in a test is the test's.
 * @throws {Error} When the choose or a step is refused, which means the fixture is wrong.
 */
export async function choroplethFrom(table: string, ...steps: Step[]): Promise<StudioProject> {
  const states = await loadGeography('us-states');
  const context = { now: Date.now, newId: () => crypto.randomUUID(), geography: () => states };
  let project = newChartFromText(table);
  const calls: Step[] = [
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    ...steps,
  ];
  for (const call of calls) {
    const applied = applyOperation(project, call, context);
    if (!applied.ok) throw new Error(`${call.name} was refused: ${applied.message}`);
    project = applied.project;
  }
  return project;
}

/** {@link choroplethFrom} the fifty-state table above. */
export function colorMapProject(...steps: Step[]): Promise<StudioProject> {
  return choroplethFrom(pastedTable(), ...steps);
}
