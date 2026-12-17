/** Checks who may read a chart's last agent edit through the assembled accounts app. */
import { afterAll, beforeAll, expect, onTestFinished, test } from 'bun:test';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../../../src/app';
import { createAttribution } from '../../../src/attribution/attribution';
import { ErrorEnvelope, errorTable } from '../../../src/errors';
import { createFileStore } from '../../../src/file-store/file-store';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { tempFolder } from '../../helpers/temp-folder';

const NOW = Date.now();
const deps = accountsDeps({ now: () => NOW });
let browser: Browser;
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  browser = await signIn(deps, 'bea@example.org');
});
afterAll(() => deps.db.close());

/** A file-backed accounts app where Bea's agent committed one batch to chart-1. */
async function fixture() {
  const store = await createFileStore(tempFolder('studio-accounts-agent-edit-'), {
    now: () => NOW,
  });
  onTestFinished(() => store.close());
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: 'unused',
    folder: '/charts',
    version: 'test',
    store,
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  // The MCP tools write through the member's attributed store, as here.
  await createAttribution(deps.db)
    .storeFor(store, browser.member.id)
    .put(chartFixture(), {
      expectedRevision: null,
      origin: { by: 'Claude Code', changes: [{ operation: 'theme.apply', label: 'Apply X' }] },
    });
  const request = (path: string, headers: Record<string, string>) =>
    app.request(`${deps.site.origin}/_studio/v1${path}`, {
      headers: {
        host: deps.site.host,
        origin: deps.site.origin,
        'x-request-id': 'agent-edit-test',
        ...headers,
      },
    });
  return { request };
}

test('a signed-in member reads the batch an attributed agent write committed', async () => {
  const { request } = await fixture();
  const response = await request('/charts/chart-1/last-agent-edit', { cookie: browser.cookie });
  expect([response.status, response.headers.get('cache-control'), await response.json()]).toEqual([
    200,
    'no-store',
    { edit: { revision: 1, client: 'Claude Code', changes: ['Applied a theme'] } },
  ]);
});

test('a signed-out request gets the signed-out envelope and no edit', async () => {
  const { request } = await fixture();
  const response = await request('/charts/chart-1/last-agent-edit', {
    cookie: '__Host-openstudio_session=garbage',
  });
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    errorTable.signed_out.status,
    {
      error: {
        code: 'signed_out',
        message: errorTable.signed_out.message,
        requestId: 'agent-edit-test',
      },
    },
  ]);
});
