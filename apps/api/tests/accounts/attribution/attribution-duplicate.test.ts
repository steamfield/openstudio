/** Checks that an agent's duplicate_chart copy is attributed to its member and carries no assistant record. */
import { expect, test } from 'bun:test';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createAgentToken } from '../../../src/accounts/agent-tokens';
import { ENVELOPE } from '../../helpers/mcp-client';
import { fixture } from './fixture';

/** Ada's chart-1 with her private assistant record, and Bea's agent calling duplicate_chart. */
async function adaChartAndBeaAgent() {
  const f = await fixture();
  await f.put(f.browsers.ada, chartFixture().body);
  const assistant = {
    sendRows: true,
    transcript: { entries: [{ role: 'you', id: 'ada', text: 'Ada private' }] },
  };
  const saved = await f.request(f.browsers.ada, '/charts/chart-1/assistant', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(assistant),
  });
  expect(saved.status).toBe(204);
  const { token } = createAgentToken(
    f.deps.db,
    { userId: f.bea.id, name: 'test agent', expiresAt: null },
    f.deps.clock,
  );
  const duplicate = async () => {
    const response = await f.app.request(`${f.deps.site.origin}/mcp`, {
      method: 'POST',
      headers: {
        host: f.deps.site.host,
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'Mcp-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': 'duplicate_chart',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'duplicate_chart',
          arguments: { id: 'chart-1', revision: 1, image: false },
          _meta: ENVELOPE,
        },
      }),
    });
    return { status: response.status, body: await response.json() };
  };
  return { f, assistant, duplicate };
}

test('an agent copy records its member as creator and keeps the source author', async () => {
  const { f, duplicate } = await adaChartAndBeaAgent();
  const { status, body } = await duplicate();
  expect([status, body.error, body.result.isError]).toEqual([200, undefined, undefined]);
  const ada = { id: f.ada.id, name: 'Ada' };
  const bea = { id: f.bea.id, name: 'Bea' };
  const reader = f.attribution.storeFor(f.store, f.ada.id);
  expect([await reader.getMeta('chart-1'), await reader.getMeta('agent-chart')]).toEqual([
    { ...(await f.rawMeta('chart-1')), createdBy: ada, updatedBy: ada },
    { ...(await f.rawMeta('agent-chart')), createdBy: bea, updatedBy: bea },
  ]);
  expect((await f.rawRecord('agent-chart')).body).toBe((await f.rawRecord('chart-1')).body);
  expect([
    await reader.personParts?.('chart-1'),
    await reader.personParts?.('agent-chart'),
  ]).toEqual([{ status: 'none' }, { status: 'known', parts: [] }]);
});

test('an agent copy carries no assistant record for any member', async () => {
  const { f, assistant, duplicate } = await adaChartAndBeaAgent();
  const { body } = await duplicate();
  expect(body.result.isError).toBeUndefined();
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([
    { chartId: 'chart-1', userId: f.ada.id, record: JSON.stringify(assistant) },
  ]);
  expect(JSON.stringify(body)).not.toContain('Ada private');
});
