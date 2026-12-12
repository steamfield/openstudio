/** Covers create_chart for choropleth maps and the stores keeping the saved form. */
import { afterEach, expect, test } from 'bun:test';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { BUNDLED_GEOGRAPHY_IDS, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { serializeProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { testApp } from '../helpers/app';
import { mcpClient } from '../helpers/mcp-client';
import {
  attachedChoropleth,
  cleanups,
  FULL_CSV,
  failingOnce,
  LOAD_FAILURE,
  placeholderChoropleth,
  regionsOf,
  STATES_CSV,
  stored,
  textOf,
  workspace,
} from './map.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

test('a failed boundary load makes create_chart fail with the server sentence, writes nothing, and the next call recovers', async () => {
  const { client, folder, records } = await workspace(failingOnce());
  const warnings = () => records.filter(({ level }) => level === 'warn').map(({ msg }) => msg);
  const call = {
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states', image: false },
  };
  const failed = await client.callTool(call);
  expect({ isError: failed.isError, text: textOf(failed) }).toEqual({
    isError: true,
    text: LOAD_FAILURE,
  });
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
  expect(warnings()).toEqual(['MCP geography load failed']);

  const retried = await client.callTool(call);
  expect(retried.isError).not.toBe(true);
  expect(await readdir(join(folder, 'charts'))).toEqual(['chart-1.studio.json']);
  expect(JSON.parse(await stored(folder, 'chart-1')).geography.source).toEqual({
    kind: 'bundled',
    id: 'us-states',
  });
});

test('create_chart makes a choropleth that saves without boundaries or keys and draws its regions', async () => {
  const { client, folder } = await workspace();
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states' },
  });
  expect(created.isError).not.toBe(true);
  const picture = (created.content as { type: string; mimeType?: string; data?: string }[]).find(
    (block) => block.type === 'image',
  );
  expect(picture?.mimeType).toBe('image/png');
  expect(
    Buffer.from(picture?.data ?? '', 'base64')
      .subarray(0, 8)
      .toString('hex'),
  ).toBe('89504e470d0a1a0a');

  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  expect(saved.geography).toEqual({
    source: { kind: 'bundled', id: 'us-states' },
    match: { columns: ['State'] },
  });
  expect(saved.spec.data.length).toBe(4);
  for (const row of [...saved.spec.data, ...saved.source])
    expect(Object.keys(row)).not.toContain('Region id');

  const svg = textOf(
    await client.callTool({ name: 'render_chart', arguments: { id: 'chart-1', format: 'svg' } }),
  );
  const regions = regionsOf(svg);
  const texas = regions.find(({ name }) => name === 'Texas');
  const alabama = regions.find(({ name }) => name === 'Alabama');
  expect(regions.length).toBe(51);
  expect(texas?.noData).toBe(false);
  expect(alabama?.noData).toBe(true);
  expect(texas?.fill).not.toBe(alabama?.fill);
});

test('create_chart ignores geography on a type that is not a map', async () => {
  const { client, folder } = await workspace();
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'table', geography: 'us-states', image: false },
  });
  expect(created.isError).not.toBe(true);
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.geography).toBeUndefined();
});

test('the create_chart description and schema name the four geography ids and every listed chart type', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  cleanups.push(() => client.close());
  const listed = textOf(await client.callTool({ name: 'list_chart_types', arguments: {} }));
  const tool = (await client.listTools()).tools.find(({ name }) => name === 'create_chart');
  const properties = (tool?.inputSchema.properties ?? {}) as Record<string, { enum?: string[] }>;
  expect(BUNDLED_GEOGRAPHY_IDS.filter((id) => !tool?.description?.includes(id))).toEqual([]);
  expect(properties.geography?.enum).toEqual([...BUNDLED_GEOGRAPHY_IDS]);
  const listedIds = [...listed.matchAll(/^- ([A-Za-z-]+):/gm)].map(([, id]) => id);
  expect([...(properties.type?.enum ?? [])].sort()).toEqual([...listedIds].sort());
});

// The routes and saveChart strip before a store sees the body; map-regressions checks each on a
// memory store, which keeps the body as given. This checks that the file store strips a body
// written to it directly (its put and its file text both strip, so it fails only with both gone).
test('the file store writes an attached bundled map put to it directly in saved form', async () => {
  const { folder, store } = await workspace();
  const attached = await attachedChoropleth(FULL_CSV);
  const savedForm = JSON.parse(serializeProject(attached));
  const attachedText = JSON.stringify({ ...savedForm, spec: attached.spec });
  expect(attachedText).toContain('"Region id":"');
  await store.put({ meta: { id: 'direct' }, body: attachedText });
  const direct = JSON.parse(await stored(folder, 'direct'));
  expect(direct).toEqual(savedForm);
  expect(direct.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('the PUT route stores a map an earlier build sent at version 2 at version 3, and nothing else changes', async () => {
  const stripped = serializeProject(await attachedChoropleth(FULL_CSV));
  const earlier = stripped.replace('"version":3', '"version":2');
  expect(earlier).not.toBe(stripped);
  const { app } = testApp();
  const put = await app.request('/_studio/v1/charts/chart-1', {
    method: 'PUT',
    headers: { 'If-None-Match': '*', 'Content-Type': 'application/json' },
    body: earlier,
  });
  expect(put.status).toBe(200);
  const read = await app.request('/_studio/v1/charts/chart-1');
  expect((await read.json()).body).toBe(stripped);
});

test('deriveMeta over a saved bundled map gives its type label and title without loading boundaries', () => {
  const project = placeholderChoropleth();
  const meta = deriveMeta('chart-1', serializeProject(project), null, 100);
  expect({ typeLabel: meta.typeLabel, title: meta.title }).toEqual({
    typeLabel: 'Choropleth map',
    title: 'What does your data show?',
  });
});
