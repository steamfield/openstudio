/**
 * A saved bundled map opens with its boundaries attached, says so when a set will not load,
 * saves without its geometry, and takes the set along when an operation names one.
 */
import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { attachGeography } from '@openstudio/core/geography/attach';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import { afterEach, beforeAll, expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { forgetKey } from '../assistant/keys/vault';
import { openStore } from '../store/open-store';
import {
  connectEndpoint,
  recordedReply,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { saveStatus } from '../test/autosave';
import {
  captureProjectDownload,
  captureProjectDownloadBytes,
  renameDocument,
} from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { goToStep, preview } from '../test/visualize-step';
import { loadedGeography } from './geography';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
type Row = Record<string, string | number>;

const NOT_LOADED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';
const STATES_NOT_LOADED =
  'The US states boundaries could not be loaded. Check the connection and try again.';
const EXPORT_REFUSED =
  "This map's boundaries have not loaded, so it cannot be exported. Press Try again on the map, then export.";
const UNKNOWN_GEOGRAPHY =
  'This map uses the geography “atlantis”, which this version does not have. Update OpenStudio to open it.';
const ATLAS_LOADS = /(states-10m|counties-10m|countries-50m)/;

const STATE_ROWS: Row[] = [
  { State: 'Texas', Rate: 4.2 },
  { State: 'Ohio', Rate: 3.1 },
  { State: 'California', Rate: 5.4 },
  { State: 'Washington', Rate: 4.6 },
];
const COUNTY_ROWS: Row[] = [
  { FIPS: '48453', Rate: 4.2 },
  { FIPS: '48201', Rate: 3.1 },
];
const COUNTIES_NOT_LOADED_REFUSAL =
  'The US counties boundaries are not loaded, so this change cannot run. Try again.';
const COUNTRY_ROWS: Row[] = [
  { Country: 'Japan', Rate: 2.6 },
  { Country: 'Brazil', Rate: 7.9 },
];

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

/** The choropleth spec the editor keeps: source rows only, the placeholder topology, keyed on Region id. */
function mapSpec(rows: Row[], title: string): GeoMapSpec {
  return {
    type: 'map',
    data: rows,
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title },
  };
}

/** A bundled map project before its boundaries are attached, matched on `column`. */
function bundledMap(id: BundledGeographyId, column: string, rows: Row[], title: string) {
  return {
    ...newProject(mapSpec(rows, title)),
    geography: { source: { kind: 'bundled' as const, id }, match: { columns: [column] } },
  };
}

/** A US states map as the editor holds it once opened: the real set loaded and attached. */
async function attachedStates(title: string, rows = STATE_ROWS): Promise<StudioProject> {
  return attachGeography(
    bundledMap('us-states', 'State', rows, title),
    await loadGeography('us-states'),
  );
}

/** `project` with its chart title replaced, the one change the rename makes. */
function retitled(project: StudioProject, title: string): StudioProject {
  return { ...project, spec: { ...project.spec, chrome: { ...project.spec.chrome, title } } };
}

/** The map's regions by the names OpenChart gives them. */
function region(studio: Studio, name: string) {
  return preview(studio).getByRole('listitem', { name, exact: true });
}

function chartTitle(studio: Studio, title: string) {
  return studio.getByRole('button', { name: `${title}, document menu`, exact: true });
}

function undoButton(studio: Studio) {
  return studio
    .getByRole('main', { name: 'Canvas' })
    .getByRole('button', { name: 'Undo', exact: true });
}

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** Makes the world boundaries' module fail to load, as it does offline or with a stale chunk. */
function failWorldAtlas() {
  vi.doMock('world-atlas/countries-50m.json', () => {
    throw new Error('Failed to fetch dynamically imported module.');
  });
  onTestFinished(() => vi.doUnmock('world-atlas/countries-50m.json'));
}

/** A table project, the starting point for choosing a map. */
function countyTable(): StudioProject {
  const table: TableSpec = {
    type: 'table',
    data: COUNTY_ROWS,
    columns: [{ key: 'FIPS' }, { key: 'Rate' }],
    search: false,
    chrome: { title: 'Rates by county' },
  };
  return newProject(table);
}

/** Which bundled sets the editor holds loaded. */
function loadedSets(): BundledGeographyId[] {
  return BUNDLED_GEOGRAPHY_IDS.filter((id) => loadedGeography(id) !== undefined);
}

test('Opening a chart that is not a map requests no geography module', async () => {
  performance.clearResourceTimings();
  const loadedBefore = loadedSets();
  await renderStudio();
  const requested = performance
    .getEntriesByType('resource')
    .map(({ name }) => name)
    .filter((name) => ATLAS_LOADS.test(name));
  expect(requested).toEqual([]);
  // Opening it loaded no set: when this runs first, the editor holds none at all.
  expect(loadedSets()).toEqual(loadedBefore);
});

test('Opening a saved bundled map from the library draws its regions and shows no notice', async () => {
  const studio = await renderStudio({ project: await attachedStates('Rates by state') });
  await expect.element(region(studio, 'Texas: 4.20')).toBeVisible();
  await expect.element(region(studio, 'Ohio: 3.10')).toBeVisible();
  await expect.element(region(studio, 'Alabama: no data')).toBeVisible();
  await expect
    .element(studio.getByText(STATES_NOT_LOADED, { exact: true }))
    .not.toBeInTheDocument();
});

test('Importing a saved project with a bundled geography attaches its boundaries', async () => {
  const text = serializeProject(await attachedStates('Imported rates'));
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('textbox', { name: 'Your data' }).fill(text);
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect.element(chartTitle(studio, 'Imported rates')).toBeVisible();
  await goToStep(studio, 'Visualize');
  await expect.element(region(studio, 'Texas: 4.20')).toBeVisible();
  await expect.element(region(studio, 'Alabama: no data')).toBeVisible();
  await expect
    .element(studio.getByText(STATES_NOT_LOADED, { exact: true }))
    .not.toBeInTheDocument();
});

test('Importing a saved project with an unknown geography id is refused with its sentence', async () => {
  const saved = JSON.parse(serializeProject(await attachedStates('Imported rates')));
  saved.geography.source.id = 'atlantis';
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('textbox', { name: 'Your data' }).fill(JSON.stringify(saved));
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expect
    .element(studio.getByRole('alert').getByText(UNKNOWN_GEOGRAPHY, { exact: true }))
    .toBeVisible();
  await expect.element(chartTitle(studio, 'Imported rates')).not.toBeInTheDocument();
});

test('Autosave of an attached bundled map writes the placeholder topology, not the boundaries', async () => {
  const project = await attachedStates('Rates by state');
  const studio = await renderStudio({ project });
  await expect.element(region(studio, 'Texas: 4.20')).toBeVisible();
  await renameDocument(studio, 'Renamed rates');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const { store } = await openStore();
  const record = await store.get(openedChartId());
  if (!record) throw new Error('Expected the saved chart.');
  const saved = JSON.parse(record.body);
  expect(record.meta.title).toBe('Renamed rates');
  expect(saved.geography).toEqual(project.geography);
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  expect(saved.spec).toEqual(JSON.parse(serializeProject(retitled(project, 'Renamed rates'))).spec);
});

test('A local file changed outside the editor attaches before it replaces the map, as one undo step', async () => {
  const studio = await renderStudio({
    store: 'local',
    project: await attachedStates('Rates by state'),
  });
  if (!studio.local) throw new Error('Expected a local server.');
  await expect.element(region(studio, 'Texas: 4.20')).toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const outside = await attachedStates('Outside rates', [
    { State: 'Texas', Rate: 9 },
    { State: 'Ohio', Rate: 3.1 },
  ]);
  await studio.local.writeFile(`charts/${openedChartId()}.studio.json`, serializeProject(outside));
  await expect.element(chartTitle(studio, 'Outside rates')).toBeVisible();
  await expect.element(region(studio, 'Texas: 9')).toBeVisible();
  await expect.element(region(studio, 'California: no data')).toBeVisible();
  await expect
    .element(studio.getByText(STATES_NOT_LOADED, { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('change made outside the editor');

  await undoButton(studio).click();
  await expect.element(chartTitle(studio, 'Rates by state')).toBeVisible();
  await expect.element(region(studio, 'Texas: 4.20')).toBeVisible();
  await expect.element(region(studio, 'California: 5.40')).toBeVisible();
  await expect.element(undoButton(studio)).toBeDisabled();
});

test('The assistant chooses a choropleth on a set not yet loaded: it loads, applies in one tool call, and undo returns the table', async () => {
  // No test in this file loads the counties, so the reply's call waits for them.
  expect(loadedGeography('us-counties')).toBeUndefined();
  const original = globalThis.fetch;
  const responses = recordedReply({
    name: 'chartType.choose',
    input: { type: 'choropleth', geography: 'us-counties' },
  } satisfies OperationCall);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
  const studio = await renderStudio({ project: countyTable() });
  const placeHeader = preview(studio).getByRole('columnheader', { name: /^FIPS/ });
  await expect.element(placeHeader).toBeVisible();
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Map the rates by county');
  await studio.userEvent.keyboard('{Enter}');

  await expect.element(region(studio, 'Travis County, TX: 4.20')).toBeVisible();
  await expect.element(region(studio, 'Harris County, TX: 3.10')).toBeVisible();
  await expect.element(region(studio, 'Los Angeles County, CA: no data')).toBeVisible();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Assistant: Change chart type to Choropleth map');
  await expect
    .element(studio.getByText(COUNTIES_NOT_LOADED_REFUSAL, { exact: true }))
    .not.toBeInTheDocument();

  await undoButton(studio).click();
  await expect.element(placeHeader).toBeVisible();
  await expect.element(region(studio, 'Travis County, TX: 4.20')).not.toBeInTheDocument();
  await expect.element(undoButton(studio)).toBeDisabled();
});

// The tests below fail the world boundaries' module, which stays failed for the rest of the file,
// so they run last and use a set no earlier test loads.
test('When the set will not load the chart opens with a notice and Try again, and a title edit still saves', async () => {
  failWorldAtlas();
  const project = bundledMap('world-countries', 'Country', COUNTRY_ROWS, 'Rates by country');
  const studio = await renderStudio({ project });
  await expect.element(studio.getByText(NOT_LOADED, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Try again', exact: true }))
    .toBeVisible();
  await expect.element(chartTitle(studio, 'Rates by country')).toBeVisible();

  await renameDocument(studio, 'Renamed countries');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const { store } = await openStore();
  const record = await store.get(openedChartId());
  if (!record) throw new Error('Expected the saved chart.');
  expect(record.meta.title).toBe('Renamed countries');
  expect(JSON.parse(record.body).spec).toEqual(
    JSON.parse(serializeProject(retitled(project, 'Renamed countries'))).spec,
  );
});

test('Export image of an unattached map is refused with its sentence and writes no file', async () => {
  failWorldAtlas();
  const project = bundledMap('world-countries', 'Country', COUNTRY_ROWS, 'Rates by country');
  const studio = await renderStudio({ project, hash: '#/publish' });
  const files = captureProjectDownload();
  await studio
    .getByRole('group', { name: 'Image', exact: true })
    .getByRole('button', { name: 'Export image', exact: true })
    .click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText(EXPORT_REFUSED, { exact: true }),
    )
    .toBeVisible();
  expect(files).toEqual([]);
});

test('Download embed of an unattached map is refused with its sentence and writes no file', async () => {
  failWorldAtlas();
  const project = bundledMap('world-countries', 'Country', COUNTRY_ROWS, 'Rates by country');
  const studio = await renderStudio({ project, hash: '#/publish' });
  const files = captureProjectDownloadBytes();
  await studio
    .getByRole('group', { name: 'Embed', exact: true })
    .getByRole('button', { name: 'Download embed', exact: true })
    .click();
  await expect.element(studio.getByText(EXPORT_REFUSED, { exact: true })).toBeVisible();
  expect(files).toEqual([]);
});
