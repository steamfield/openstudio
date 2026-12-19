/**
 * Checks the workspace assistant's client in Node: model identity, the settings notices, and
 * the transport's token refresh. The panel showing a notice is in the `organization-*.browser.test.tsx` files.
 */
import type { OrganizationAssistant } from '@openstudio/assistant/proxy-wire';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createOrganizationTransport,
  modelProvider,
  type OrganizationTransport,
  organizationModels,
  readOrganization,
  readUsage,
} from './organization';

const NOT_ANSWERING = "OpenStudio's server is not answering. Try again in a minute.";
const UNREADABLE = "OpenStudio's server sent assistant settings it can't read. Reload the page.";

// The transport addresses the page's own origin, which Node has no `location` for.
beforeEach(() => vi.stubGlobal('location', { origin: 'http://studio.test' }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A transport whose settings read answers with `answer`; the other routes are never called. */
function settingsTransport(answer: () => Response): OrganizationTransport {
  const unused = () => Promise.reject(new Error('Only the settings read is expected.'));
  return { get: async () => answer(), post: unused, usage: unused };
}

it('keeps the first provider, price and order for duplicate model ids', () => {
  const config: OrganizationAssistant = {
    enabled: true,
    sendRows: true,
    ownKeys: true,
    defaultModel: { provider: 'openrouter', id: 'shared' },
    models: [
      {
        provider: 'openrouter',
        id: 'shared',
        label: 'First',
        pricing: { input: 1, output: 2 },
        contextLength: 1000,
      },
      {
        provider: 'anthropic',
        id: 'shared',
        label: 'Second',
        pricing: { input: 3, output: 4 },
        contextLength: 2000,
      },
      {
        provider: 'openai',
        id: 'other',
        label: 'Other',
        pricing: { input: 5, output: 6 },
        contextLength: null,
      },
    ],
  };
  expect(organizationModels(config)).toEqual([
    {
      id: 'shared',
      label: 'First',
      pricing: { input: 1, output: 2 },
      contextLength: 1000,
      tested: false,
      suggested: true,
    },
    { id: 'other', label: 'Other', pricing: { input: 5, output: 6 }, tested: false },
  ]);
  expect([
    modelProvider(config, 'shared'),
    modelProvider(config, 'other'),
    modelProvider(config, 'gone'),
  ]).toEqual(['openrouter', 'openai', undefined]);
});

it.each([
  ['non-JSON', () => new Response('not JSON'), UNREADABLE],
  ['wrong shape', () => Response.json({ enabled: true, models: 'bad' }), UNREADABLE],
  ['500', () => new Response(null, { status: 500 }), NOT_ANSWERING],
  [
    '401',
    () => new Response(null, { status: 401 }),
    'Signed out. Sign in again to use the assistant.',
  ],
  [
    'network',
    () => {
      throw new TypeError('Disconnected');
    },
    NOT_ANSWERING,
  ],
])('reads a %s settings answer as its notice', async (_kind, answer, notice) => {
  expect(await readOrganization(settingsTransport(answer), new AbortController().signal)).toEqual({
    kind: 'failed',
    message: notice,
  });
});

it.each(['null', 'throw', 'forbidden', 'twice', 'empty', 'non-JSON', 'abort'])(
  'handles a %s token refresh without changing the original refusal',
  async (kind) => {
    const calls: {
      token: string | null;
      method: string | undefined;
      signal: AbortSignal | null | undefined;
    }[] = [];
    const controller = new AbortController();
    const first =
      kind === 'empty'
        ? new Response(null, { status: 403 })
        : kind === 'non-JSON'
          ? new Response('no', { status: 403 })
          : Response.json(
              {
                error: {
                  code: kind === 'forbidden' ? 'forbidden' : 'csrf',
                  message: 'This page is out of date. Reload it and try again.',
                },
              },
              { status: 403 },
            );
    let refreshes = 0;
    const transport = createOrganizationTransport(
      {
        currentToken: () => 'old',
        async refreshToken() {
          refreshes += 1;
          if (kind === 'throw') throw new Error('Refresh failed');
          if (kind === 'abort') {
            controller.abort();
            controller.signal.throwIfAborted();
          }
          return kind === 'null' ? null : 'new';
        },
      },
      async (_input, init) => {
        calls.push({
          token: new Headers(init?.headers).get('X-OpenStudio-Token'),
          method: init?.method,
          signal: init?.signal,
        });
        return calls.length === 1
          ? first
          : new Response(null, { status: kind === 'twice' ? 403 : 200 });
      },
    );
    if (kind === 'abort')
      await expect(transport.get('/assistant', controller.signal)).rejects.toMatchObject({
        name: 'AbortError',
      });
    else {
      const originalBody = await first.clone().text();
      const response = await transport.get('/assistant', controller.signal);
      expect([response.status, await response.text()]).toEqual(
        kind === 'null' || kind === 'throw' || kind === 'forbidden'
          ? [403, originalBody]
          : [kind === 'twice' ? 403 : 200, ''],
      );
    }
    expect(refreshes).toBe(kind === 'forbidden' ? 0 : 1);
    expect(
      calls.map(({ token, method, signal }) => ({ token, method, aborted: signal?.aborted })),
    ).toEqual([
      { token: 'old', method: 'GET', aborted: kind === 'abort' },
      ...(['twice', 'empty', 'non-JSON'].includes(kind)
        ? [{ token: 'new', method: 'GET', aborted: false }]
        : []),
    ]);
  },
);

it('propagates transport network failures and aborts while reading settings and usage', async () => {
  const controller = new AbortController();
  const transport = createOrganizationTransport(
    { currentToken: () => 'token', refreshToken: async () => null },
    async () => {
      throw new TypeError('Offline');
    },
  );
  await expect(transport.usage(controller.signal)).rejects.toThrow('Offline');
  expect(await readOrganization(transport, controller.signal)).toEqual({
    kind: 'failed',
    message: NOT_ANSWERING,
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(await readUsage(transport, controller.signal)).toBe(null);
  expect(warn.mock.calls).toEqual([['Could not read assistant usage.', { status: undefined }]]);
  controller.abort();
  await expect(readOrganization(transport, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
  await expect(readUsage(transport, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
});
