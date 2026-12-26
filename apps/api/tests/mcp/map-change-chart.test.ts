/** Covers change_chart on maps: colour scales, regions, geography changes and refusals. */
import { afterEach, expect, test } from 'bun:test';
import { BUNDLED_GEOGRAPHY_IDS, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { saveChart } from '../../src/mcp/chart-target';
import { chartLinkLine } from '../../src/mcp/results';
import {
  COUNTIES_CSV,
  cleanups,
  LOAD_FAILURE,
  placeholderChoropleth,
  savedStatesMap,
  stored,
  textOf,
  unreachable,
  workspace,
} from './map.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

test('with the set unloadable, map.setColorScale applies to a saved map', async () => {
  const { client, context, folder } = await workspace(unreachable);
  const project = placeholderChoropleth();
  await saveChart(context, 'chart-1', project, { expectedRevision: null });
  const scale = { mode: 'stepped', method: 'quantile', classes: 4 } as const;
  const expected = applyOperation(project, { name: 'map.setColorScale', input: scale }, context);
  if (!expected.ok) throw new Error(expected.message);
  const colored = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setColorScale', input: scale }],
      image: false,
    },
  });
  expect({ isError: colored.isError, text: textOf(colored) }).toEqual({
    isError: undefined,
    text: [
      expected.label,
      'Chart: chart-1',
      'Revision: 2',
      chartLinkLine('http://127.0.0.1', 'chart-1'),
      'File: /tmp/example/charts/chart-1.studio.json',
      'The chart was saved, but the US states boundaries could not be loaded on the server to report on it or draw it. Call check_chart to try again.',
    ].join('\n\n'),
  });
  expect(JSON.parse(await stored(folder, 'chart-1'))).toEqual(
    JSON.parse(serializeProject(expected.project)),
  );
});

test('with the set unloadable, map.setGeography reports the load failure and leaves the file as it was', async () => {
  const { client, context, folder } = await workspace(unreachable);
  await saveChart(context, 'chart-1', placeholderChoropleth(), { expectedRevision: null });
  const before = await stored(folder, 'chart-1');
  const failed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setGeography', input: { id: 'us-states' } }],
    },
  });
  expect({ isError: failed.isError, text: textOf(failed) }).toEqual({
    isError: true,
    text: `Call 1 (map.setGeography): ${LOAD_FAILURE}`,
  });
  expect(await stored(folder, 'chart-1')).toBe(before);
});

test('change_chart refuses a choropleth with no geography or an unknown one and leaves the file as it was', async () => {
  const { client, context, folder } = await workspace();
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: COUNTIES_CSV, type: 'table', image: false },
  });
  const table = parseProject(await stored(folder, 'chart-1'));
  const refusalOf = (input: Record<string, unknown>) => {
    const result = applyOperation(table, { name: 'chartType.choose', input }, context);
    if (result.ok) throw new Error('Expected a refusal');
    return `Call 1 (chartType.choose): ${result.message}`;
  };

  const before = await stored(folder, 'chart-1');
  const missing = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'chartType.choose', input: { type: 'choropleth' } }],
    },
  });
  expect({ isError: missing.isError, text: textOf(missing) }).toEqual({
    isError: true,
    text: refusalOf({ type: 'choropleth' }),
  });
  expect(textOf(missing)).toContain('Choose a geography for the map');

  const unknown = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'chartType.choose', input: { type: 'choropleth', geography: 'moon' } }],
    },
  });
  expect({ isError: unknown.isError, text: textOf(unknown) }).toEqual({
    isError: true,
    text: refusalOf({ type: 'choropleth', geography: 'moon' }),
  });
  expect(BUNDLED_GEOGRAPHY_IDS.filter((id) => !textOf(unknown).includes(id))).toEqual([]);
  expect(await stored(folder, 'chart-1')).toBe(before);
});

test('change_chart turns a FIPS table into a county map after loading the set', async () => {
  const { client, folder } = await workspace();
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: COUNTIES_CSV, type: 'table', image: false },
  });
  const changed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-counties' } },
      ],
      image: false,
    },
  });
  expect(changed.isError).not.toBe(true);
  expect(textOf(changed)).toContain('Change chart type to Choropleth map');
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.geography).toEqual({
    source: { kind: 'bundled', id: 'us-counties' },
    match: { columns: ['FIPS'] },
  });
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('change_chart loads the set for map.assignRegion and saves the match', async () => {
  const { client, folder } = await savedStatesMap();
  const assigned = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.assignRegion', input: { place: 'Atlantis', featureId: '12' } }],
      image: false,
    },
  });
  expect(assigned.isError).not.toBe(true);
  expect(textOf(assigned)).toContain('Match “Atlantis” to Florida');
  expect(JSON.parse(await stored(folder, 'chart-1')).geography.match).toEqual({
    columns: ['State'],
    assign: { Atlantis: '12' },
  });
});

test('change_chart loads the new set for map.setGeography and saves it unattached', async () => {
  const { client, folder } = await savedStatesMap();
  const moved = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setGeography', input: { id: 'us-counties' } }],
      image: false,
    },
  });
  expect(moved.isError).not.toBe(true);
  expect(textOf(moved)).toContain('Change the map to US counties');
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.geography.source).toEqual({ kind: 'bundled', id: 'us-counties' });
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});
