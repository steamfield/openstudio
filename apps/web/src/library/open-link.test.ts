/** Link outcomes reach PostHog without chart contents or error messages. */

import { ChartLinkError } from '@openstudio/core/chart-link/errors';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import vectors from '@openstudio/core/test/fixtures/chart-links.json';
import { network } from '@openstudio/test-network/node';
import { logRequests } from '@openstudio/test-network/request-log';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';

/** Loads the reader once the page's address is in place, as a browser does. */
async function openLink(parameters: string) {
  const reader = await import('./open-link');
  return reader.openLink(parameters);
}

const endpoint = 'https://us.i.posthog.com/i/v0/e/';
const bar = JSON.parse(vectors[0].text);
const oversized = { ...bar, data: Array(20_001).fill(bar.data[0]) };

beforeEach(() => {
  vi.stubEnv('VITE_POSTHOG_KEY', 'phc_ci_probe');
  vi.stubEnv('VITE_POSTHOG_HOST', '');
  vi.stubGlobal('location', new URL('https://studio.steamfield.io/app/#/open?json=private'));
  vi.stubGlobal('document', { referrer: '' });
  network.use(http.post(endpoint, () => HttpResponse.json({ status: 1 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function expectedRequest(form: string, outcome: string, source = 'none') {
  return {
    method: 'POST',
    url: endpoint,
    headers: { accept: '*/*', 'content-type': 'application/json' },
    body: {
      api_key: 'phc_ci_probe',
      event: 'chart_link_opened',
      distinct_id: expect.any(String),
      properties: {
        $process_person_profile: false,
        $geoip_disable: true,
        site: 'openstudio',
        link_source: source,
        link_form: form,
        outcome,
      },
    },
  };
}

it('counts a compressed chart once without sending its contents', async () => {
  const log = logRequests(network, () => true);
  const project = await openLink(`source=opendata-ask&spec=${vectors[0].payloads.node}`);
  expect(project.spec).toEqual(bar);
  await expect.poll(() => log.sent()).toEqual([expectedRequest('spec', 'opened', 'opendata-ask')]);
});

it.each([
  ['version', 'openchart=11&spec=&json={}', 'spec', ChartLinkError],
  ['empty', 'source=Private', 'none', ChartLinkError],
  ['json', 'json=private', 'json', ChartLinkError],
  ['refused', `json=${JSON.stringify({ ...bar, privateField: true })}`, 'json', ProjectFormatError],
  ['limit', `json=${JSON.stringify(oversized)}`, 'json', ImportRefusedError],
] as const)(
  'reports only the fixed outcome %s and preserves the refusal',
  async (outcome, parameters, form, refusal) => {
    const log = logRequests(network, () => true);
    await expect(openLink(parameters)).rejects.toBeInstanceOf(refusal);
    await expect.poll(() => log.sent()).toEqual([expectedRequest(form, outcome)]);
  },
);

it('opens or refuses a link while its event is still unanswered', async () => {
  const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
  onTestFinished(() => answer());
  network.use(
    http.post(endpoint, async () => {
      await answered;
      return HttpResponse.json({ status: 1 });
    }),
  );
  const log = logRequests(network, () => true);
  const project = await openLink(`spec=${vectors[0].payloads.node}`);
  expect(project.spec).toEqual(bar);
  await expect(openLink('json=private')).rejects.toBeInstanceOf(ChartLinkError);

  answer();
  await expect
    .poll(() => log.sent())
    .toEqual([expectedRequest('spec', 'opened'), expectedRequest('json', 'json')]);
});

it('reports an unexpected failure without its message and rethrows it', async () => {
  const log = logRequests(network, () => true);
  const failure = new Error('private details');
  vi.stubGlobal(
    'DecompressionStream',
    class {
      constructor() {
        throw failure;
      }
    },
  );
  await expect(openLink(`spec=${vectors[0].payloads.node}`)).rejects.toBe(failure);
  await expect.poll(() => log.sent()).toEqual([expectedRequest('spec', 'unexpected')]);
});
