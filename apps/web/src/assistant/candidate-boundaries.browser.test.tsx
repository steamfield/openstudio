/**
 * Candidates mode loads the map boundaries a call needs before it applies, as the editor's own
 * apply path does, so a choropleth candidate builds on a set not loaded yet. Candidates also start
 * at the height the folder's settings give new charts.
 */
import { needsGeography } from '@openstudio/core/geography/reference';
import { mapOf } from '@openstudio/core/spec-kind';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, onTestFinished, test } from 'vitest';
import { loadedGeography } from '../charts/geography';
import { startFolderSettings } from '../store/folder-settings';
import { network } from '../test/network/browser';
import { localRoute, STUDIO_V1 } from '../test/network/studio-server';
import { createCandidateBuilder } from './candidate-builder';

test('A choropleth candidate on a set not loaded yet waits for it and builds attached', async () => {
  const request = pastedProject(dataTable([{ FIPS: '48453', Rate: 4.2 }]));
  const builder = createCandidateBuilder(request, () => {});
  expect(loadedGeography('us-counties')).toBeUndefined();

  builder.open('Rates by county', 'A map of each county');
  const outcome = await builder.apply({
    name: 'chartType.choose',
    input: { type: 'choropleth', geography: 'us-counties' },
  });
  builder.finish();

  expect(outcome).toEqual({ ok: true, label: 'Change chart type to Choropleth map' });
  const [candidate] = builder.finished();
  expect(builder.finished()).toHaveLength(1);
  expect(candidate?.title).toBe('Rates by county');
  expect(candidate?.project.geography).toEqual({
    source: { kind: 'bundled', id: 'us-counties' },
    match: { columns: ['FIPS'] },
  });
  expect(needsGeography(candidate!.project)).toBeUndefined();
  expect(mapOf(candidate!.project.spec)?.geo.features).toBe(
    loadedGeography('us-counties')?.geo.features,
  );
});

test("A candidate and the local suggestion take the folder's height for a table's first chart", async () => {
  network.use(
    localRoute(
      'GET',
      (path) => path === `${STUDIO_V1}/folder-settings`,
      () => Response.json({ settings: { height: 460 }, theme: null, problem: null }),
    ),
  );
  const followed = startFolderSettings({
    origin: location.origin,
    token: { currentToken: () => 'folder-token', refreshToken: async () => null },
    fetch: globalThis.fetch.bind(globalThis),
    onStale: () => () => {},
  });
  onTestFinished(followed.stop);
  await followed.opened;
  const table = pastedProject(
    dataTable([
      { Region: 'North', Value: 10 },
      { Region: 'South', Value: 20 },
    ]),
  );
  const builder = createCandidateBuilder(table, () => {});
  builder.open('By region', 'Compares both');
  await builder.apply({ name: 'chartType.choose', input: { type: 'bar' } });
  builder.finish();
  expect(builder.finished()[0]?.project.spec).toMatchObject({ height: 460 });
  expect(builder.localSuggestion()?.project.spec).toMatchObject({ height: 460 });
});
