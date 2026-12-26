/** Checks the hosted editor's only analytics request at the network boundary. */

import vectors from '@openstudio/core/test/fixtures/chart-links.json';
import { network } from '@openstudio/test-network/node';
import { logRequests } from '@openstudio/test-network/request-log';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';

const hosted = 'https://studio.steamfield.io';
const endpoint = 'https://us.i.posthog.com/i/v0/e/';
const key = 'phc_ci_probe';
const LINK = `source=opendata-ask&spec=${vectors[0].payloads.node}`;
const opened = {
  source: 'opendata-ask',
  form: 'spec',
  outcome: 'opened',
  includeReferrer: true,
} as const;

beforeEach(() => {
  // Each page starts with its own referrer.
  vi.resetModules();
  vi.stubGlobal('location', new URL(`${hosted}/app/#/open?spec=private`));
  vi.stubGlobal('document', { referrer: 'https://ask.example/search?q=private' });
  vi.stubEnv('VITE_POSTHOG_KEY', key);
  vi.stubEnv('VITE_POSTHOG_HOST', '');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function capture(url = endpoint) {
  network.use(http.post(url, () => HttpResponse.json({ status: 1 })));
  return logRequests(network, () => true);
}

function event(referrer?: string, form = 'spec') {
  return {
    method: 'POST',
    url: endpoint,
    headers: { accept: '*/*', 'content-type': 'application/json' },
    body: {
      api_key: key,
      event: 'chart_link_opened',
      distinct_id: expect.stringMatching(
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
      ),
      properties: {
        $process_person_profile: false,
        $geoip_disable: true,
        site: 'openstudio',
        link_source: 'opendata-ask',
        link_form: form,
        outcome: 'opened',
        ...(referrer ? { referrer_host: referrer } : {}),
      },
    },
  };
}

it.each([
  ['without a key', hosted, ''],
  ['on another origin with the key', 'https://studio.steamfield.io:8443', key],
])('sends nothing %s', async (_, origin, token) => {
  const log = capture();
  vi.stubEnv('VITE_POSTHOG_KEY', token);
  vi.stubGlobal('location', new URL(origin));
  const { reportLinkOpened } = await import('./link-analytics');
  await reportLinkOpened(opened);
  expect(await log.sent()).toEqual([]);
});

it('uses a fresh id for each link and only the first gets the referring host', async () => {
  const log = capture();
  const { openLink } = await import('../library/open-link');
  await openLink(LINK);
  await openLink(LINK);
  await expect.poll(() => log.sent()).toEqual([event('ask.example'), event()]);
  const sent = await log.sent();
  const ids = sent.map(({ body }) => (body as { distinct_id: string }).distinct_id);
  expect(ids[0]).not.toEqual(ids[1]);
});

it('gives no referring host to a link pasted into a page that loaded without one', async () => {
  const log = capture();
  vi.stubGlobal('location', new URL(`${hosted}/app/#/`));
  const { openLink } = await import('../library/open-link');
  vi.stubGlobal('location', new URL(`${hosted}/app/#/open?${LINK}`));
  await openLink(LINK);
  await expect.poll(() => log.sent()).toEqual([event()]);
});

it('keeps the referrer on the first link when a later link finishes first', async () => {
  const log = capture();
  const { openLink } = await import('../library/open-link');
  const first = openLink(LINK);
  await openLink(`source=opendata-ask&json=${vectors[0].text}`);
  await first;
  await expect.poll(() => log.sent()).toEqual([event(undefined, 'json'), event('ask.example')]);
});

it.each(['not a URL', `${hosted}/`])('omits the referrer for %s', async (referrer) => {
  const url = 'https://eu.i.posthog.com/i/v0/e/';
  const log = capture(url);
  vi.stubGlobal('document', { referrer });
  vi.stubEnv('VITE_POSTHOG_HOST', 'https://eu.i.posthog.com/');
  const { reportLinkOpened } = await import('./link-analytics');
  await reportLinkOpened(opened);
  expect(await log.sent()).toEqual([{ ...event(), url }]);
});

it('keeps the path of a proxied host', async () => {
  const url = 'https://site.example/ingest/i/v0/e/';
  const log = capture(url);
  vi.stubEnv('VITE_POSTHOG_HOST', 'https://site.example/ingest');
  const { reportLinkOpened } = await import('./link-analytics');
  await reportLinkOpened(opened);
  expect(await log.sent()).toEqual([{ ...event('ask.example'), url }]);
});

it('ignores a rejected request', async () => {
  network.use(http.post(endpoint, () => HttpResponse.error()));
  const log = logRequests(network, () => true);
  const { reportLinkOpened } = await import('./link-analytics');
  await expect(reportLinkOpened(opened)).resolves.toBeUndefined();
  expect(await log.sent()).toEqual([event('ask.example')]);
});

it('ignores a synchronous refusal even on a keepalive request', async () => {
  // MSW can reject fetch but cannot throw before it returns a promise.
  const blocked = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
    throw new Error('Blocked');
  });
  onTestFinished(() => blocked.mockRestore());
  const { reportLinkOpened } = await import('./link-analytics');
  await expect(reportLinkOpened(opened)).resolves.toBeUndefined();
  expect(blocked.mock.calls[0]?.[1]).toMatchObject({
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
  });
});
