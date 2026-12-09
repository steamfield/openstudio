/**
 * Candidates mode loads the map boundaries a call needs before it applies, as the editor's own
 * apply path does, so a choropleth candidate builds on a set not loaded yet.
 */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { needsGeography } from '@openstudio/core/geography/reference';
import { newProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { loadedGeography } from '../charts/geography';
import { createCandidateBuilder } from './candidate-builder';

test('A choropleth candidate on a set not loaded yet waits for it and builds attached', async () => {
  const table: TableSpec = {
    type: 'table',
    data: [{ FIPS: '48453', Rate: 4.2 }],
    columns: [{ key: 'FIPS' }, { key: 'Rate' }],
    search: false,
  };
  const request = newProject(table);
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
