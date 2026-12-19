/**
 * Maps in accounts mode. Every chart write there goes through `Attribution.storeFor`, which hands
 * the body to the file store: a bundled map must still be saved without its boundaries, its
 * matched `Region id` values or its shared point rows, at format version 3, with the member who
 * wrote it recorded; an uploaded map keeps its shapes on one line under the compact 20 MB limit.
 */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { loadGeography } from '@openstudio/geography/load';
import { wardGridOfSize } from '@openstudio/geography/test/generated-uploads';
import { uploadedChoropleth } from '@openstudio/geography/test/uploaded-project';
import { createAgentToken } from '../../../src/accounts/agent-tokens';
import { ENVELOPE } from '../../helpers/mcp-client';
import { fixture } from './fixture';

const STATES_CSV = 'State,Rate\nTexas,12.5\nCalifornia,9.1\nOhio,7.3';

/** A choropleth built the way the editor builds one: choose over a table with the set loaded. */
async function attachedChoropleth(): Promise<StudioProject> {
  const loaded = await loadGeography('us-states');
  const chosen = applyOperation(
    newChartFromText(STATES_CSV),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    { now: () => 100, newId: () => 'x', geography: () => loaded },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  return chosen.project;
}

/** A symbol map placed on its regions, whose points draw the map's own rows. */
async function attachedSymbolMap(): Promise<StudioProject> {
  const loaded = await loadGeography('us-states');
  const chosen = applyOperation(
    newChartFromText(STATES_CSV),
    { name: 'chartType.choose', input: { type: 'symbolMap', geography: 'us-states' } },
    { now: () => 100, newId: () => 'x', geography: () => loaded },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  return chosen.project;
}

/** Every key the saved map's drawn and source rows carry, sorted; `Region id` must not be one. */
function rowKeys(file: { spec: { data: object[] }; source: object[] }): string[] {
  return [...new Set([...file.spec.data, ...file.source].flatMap(Object.keys))].sort();
}

const chartFile = (folder: string, id: string) =>
  readFile(join(folder, 'charts', `${id}.studio.json`), 'utf8');

test.each([
  ['choropleth', attachedChoropleth],
  ['symbol map on regions', attachedSymbolMap],
])(
  'a member PUT of an attached %s stores its saved form at version 3 and records the member',
  async (_kind, build) => {
    const f = await fixture();
    const attached = await build();
    const savedForm = JSON.parse(serializeProject(attached));
    // What an earlier build would send: the attached spec, with keys and geometry, at version 2.
    const sent = JSON.stringify({ ...savedForm, version: 2, spec: attached.spec });
    expect(sent).toContain('"Region id":"');

    const put = await f.put(f.browsers.ada, sent);
    expect(put.status).toBe(200);

    const file = JSON.parse(await chartFile(f.folder, 'chart-1'));
    expect(file).toEqual(savedForm);
    expect(file.version).toBe(3);
    expect(file.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
    expect(rowKeys(file)).toEqual(['Rate', 'State', '_rowId']);
    if (file.spec.points) expect(file.spec.points.data).toEqual([]);
    const ada = { id: f.ada.id, name: f.ada.name };
    expect(await f.attribution.storeFor(f.store, f.bea.id).getMeta('chart-1')).toEqual({
      ...(await f.rawMeta('chart-1')),
      createdBy: ada,
      updatedBy: ada,
    });
  },
);

test('an agent create_chart in accounts mode saves a choropleth stripped at version 3 and records the agent member', async () => {
  const f = await fixture();
  const { token } = createAgentToken(
    f.deps.db,
    { userId: f.bea.id, name: 'test agent', expiresAt: null },
    f.deps.clock,
  );
  const call = async (args: unknown) => {
    const response = await f.app.request(`${f.deps.site.origin}/mcp`, {
      method: 'POST',
      headers: {
        host: f.deps.site.host,
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'Mcp-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': 'create_chart',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'create_chart', arguments: args, _meta: ENVELOPE },
      }),
    });
    const result = await response.json();
    expect([response.status, result.error, result.result.isError]).toEqual([
      200,
      undefined,
      undefined,
    ]);
  };
  await call({
    csv: STATES_CSV,
    type: 'choropleth',
    geography: 'us-states',
    open: false,
    image: false,
  });

  const file = JSON.parse(await chartFile(f.folder, 'agent-chart'));
  expect(file.version).toBe(3);
  expect(file.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  expect(file.geography).toEqual({
    source: { kind: 'bundled', id: 'us-states' },
    match: { columns: ['State'] },
  });
  expect(rowKeys(file)).toEqual(['Rate', 'State', '_rowId']);
  const bea = { id: f.bea.id, name: 'Bea' };
  expect(await f.attribution.storeFor(f.store, f.ada.id).getMeta('agent-chart')).toEqual({
    ...(await f.rawMeta('agent-chart')),
    createdBy: bea,
    updatedBy: bea,
  });
});

test('a member PUT of a chart that is not a map stores it at version 2', async () => {
  const f = await fixture();
  const body = serializeProject(newChartFromText('Month,Revenue\nJan,10\nFeb,20'));
  const put = await f.put(f.browsers.ada, body);
  expect(put.status).toBe(200);
  const file = JSON.parse(await chartFile(f.folder, 'chart-1'));
  expect(file).toEqual(JSON.parse(body));
  expect(file.version).toBe(2);
});

test('a member PUT of a map on an 8 MB upload writes its shapes on one line and reads back', async () => {
  const f = await fixture();
  const features: unknown = JSON.parse(wardGridOfSize(8_000_000));
  const rows = Array.from({ length: 300 }, (_, index) => ({
    Ward: `Ward ${index + 1}`,
    Rate: index % 10,
  }));
  const project = uploadedChoropleth('wards', { features, idField: 'name' }, rows);
  const body = serializeProject(project);

  const put = await f.put(f.browsers.ada, body);
  expect(put.status).toBe(200);

  const file = await chartFile(f.folder, 'chart-1');
  const featuresLine = file.split('\n').find((line) => line.trimStart().startsWith('"features"'));
  expect(featuresLine).toBe(
    `      "features": ${JSON.stringify(mapOf(project.spec)?.geo.features)},`,
  );
  expect(new TextEncoder().encode(file).length).toBeLessThanOrEqual(20_000_000);
  expect(parseProject(file)).toEqual(parseProject(body));
});
