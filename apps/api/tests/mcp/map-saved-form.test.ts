/** Covers the chart routes and saveChart keeping a map in its saved, unattached form. */
import { afterEach, expect, test } from 'bun:test';
import { UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { serializeProject } from '@openstudio/core/project';
import { saveChart } from '../../src/mcp/chart-target';
import { testApp } from '../helpers/app';
import { mcpClient } from '../helpers/mcp-client';
import {
  attachedChoropleth,
  cleanups,
  STATES_CSV,
  withWorldGeometry,
} from './map-loader.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** PUTs `body` as chart `id` on `app` and returns the text the store then holds. */
async function putAndRead(app: ReturnType<typeof testApp>['app'], id: string, body: string) {
  const put = await app.request(`/_studio/v1/charts/${id}`, {
    method: 'PUT',
    headers: { 'If-None-Match': '*', 'Content-Type': 'application/json' },
    body,
  });
  expect(put.status).toBe(200);
  const read = await app.request(`/_studio/v1/charts/${id}`);
  return ((await read.json()) as { body: string }).body;
}

test('the routes strip only the spec of a body with bundled geometry and keep the client’s other fields as sent', async () => {
  const attached = await attachedChoropleth(STATES_CSV);
  const saved = JSON.parse(serializeProject(attached));
  const sent = { ...saved, writtenBy: 'client-9.9.9', spec: attached.spec };
  const { app } = testApp();
  expect(JSON.parse(await putAndRead(app, 'chart-1', JSON.stringify(sent)))).toEqual({
    ...saved,
    writtenBy: 'client-9.9.9',
  });
});

test('the routes store a body naming US states but carrying world geometry without that geometry', async () => {
  const attached = await attachedChoropleth(STATES_CSV);
  const saved = JSON.parse(serializeProject(attached));
  const sent = { ...(await withWorldGeometry(attached)), writtenBy: 'client-9.9.9' };
  const { app } = testApp();
  expect(JSON.parse(await putAndRead(app, 'chart-1', JSON.stringify(sent)))).toEqual({
    ...saved,
    writtenBy: 'client-9.9.9',
  });
});

test('the routes keep the bytes of a body that has nothing to strip, map or chart', async () => {
  const savedMap = serializeProject(await attachedChoropleth(STATES_CSV));
  const chart = JSON.stringify(newChartFromText(STATES_CSV), null, 3);
  const { app } = testApp();
  expect(await putAndRead(app, 'chart-1', savedMap)).toBe(savedMap);
  expect(await putAndRead(app, 'chart-2', chart)).toBe(chart);
});

test('saveChart writes an attached map in saved form to a store that takes the body as given', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  cleanups.unshift(() => client.close());
  const attached = await attachedChoropleth(STATES_CSV);
  expect(JSON.stringify(attached.spec)).toContain('"Region id":"');
  await saveChart(context, 'chart-1', attached, { expectedRevision: null });
  const body = (await store.get('chart-1'))?.body ?? '';
  expect(JSON.parse(body).spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  expect(body).not.toContain('"Region id":"');
  expect(body).toBe(serializeProject(attached));
});
