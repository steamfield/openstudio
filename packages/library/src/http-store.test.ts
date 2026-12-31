import { network } from '@openstudio/test-network/node';
import { studioRoute } from '@openstudio/test-network/studio';
/** Exercises the HTTP chart store: credential retry, folder changes, unreadable responses and accounts access refusals. */
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { chartFixture } from '../test/chart-fixtures';
import {
  FOLDER_CHANGED_MESSAGE,
  ForbiddenError,
  SignedOutError,
  StoreFolderChangedError,
  StoreStoppedError,
  StoreUnavailableError,
} from './errors';
import { createHttpStore, type StoreToken } from './http-store';

function setup(responses: Response[]) {
  const requests: string[] = [];
  let credential = 'expired';
  network.use(
    studioRoute('https://studio.example.org', ({ request }) => {
      requests.push(request.url.endsWith('/page') ? './' : request.url);
      if (request.url.endsWith('/page')) return new Response('refreshed');
      const response = responses.shift();
      if (!response) throw new Error('Unexpected request.');
      return response;
    }),
  );
  const store = createHttpStore('https://studio.example.org', {
    fetch: globalThis.fetch,
    token: {
      currentToken: () => credential,
      async refreshToken() {
        credential = await (await fetch('https://studio.example.org/page')).text();
        return credential;
      },
    },
  });
  return { store, requests };
}

it('uses the holder for every request and retries the rejected credential through it', async () => {
  const record = chartFixture();
  let value = 'expired';
  const refreshes: { rejected: string; signal: AbortSignal | undefined }[] = [];
  const token: StoreToken = {
    currentToken: () => value,
    async refreshToken(rejected, signal) {
      refreshes.push({ rejected, signal });
      value = 'refreshed';
      return value;
    },
  };
  const requests: { path: string; token: string | null }[] = [];
  network.use(
    studioRoute('http://127.0.0.1', async ({ request }) => {
      const credential = request.headers.get('X-OpenStudio-Token');
      const path = request.url;
      requests.push({ path, token: credential });
      if (credential === 'expired') return new Response(null, { status: 403 });
      return Response.json(
        path.endsWith('/meta') ? record.meta : { charts: [record.meta], misnamed: [] },
      );
    }),
  );
  const store = createHttpStore('http://127.0.0.1', {
    token,
    fetch: globalThis.fetch,
  });
  expect(await store.list()).toEqual([record.meta]);
  value = 'refreshed-by-stream';
  expect(await store.getMeta(record.meta.id)).toEqual(record.meta);
  expect({ requests, refreshes }).toEqual({
    requests: [
      { path: 'http://127.0.0.1/_studio/v1/charts', token: 'expired' },
      { path: 'http://127.0.0.1/_studio/v1/charts', token: 'refreshed' },
      { path: 'http://127.0.0.1/_studio/v1/charts/chart-1/meta', token: 'refreshed-by-stream' },
    ],
    refreshes: [{ rejected: 'expired', signal: undefined }],
  });
});

it('preserves the folder-change refusal from the holder instead of wrapping it as a connection failure', async () => {
  network.use(
    studioRoute('http://127.0.0.1', () => {
      return new Response(null, { status: 403 });
    }),
  );
  const store = createHttpStore('http://127.0.0.1', {
    token: {
      currentToken: () => 'expired',
      async refreshToken() {
        throw new StoreFolderChangedError();
      },
    },
    fetch: globalThis.fetch,
  });
  const error = await store.list().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(StoreFolderChangedError);
  expect(error).toEqual(new StoreFolderChangedError());
  expect(error).toHaveProperty('message', FOLDER_CHANGED_MESSAGE);
});

it.each([200, 502])(
  'keeps the unreadable response body and status %s in the diagnostic cause',
  async (status) => {
    const body = '<html>Private proxy details</html>';
    network.use(
      studioRoute('http://127.0.0.1', () => {
        return new Response(body, { status });
      }),
    );
    const store = createHttpStore('http://127.0.0.1', {
      token: { currentToken: () => 'token', refreshToken: async () => null },
      fetch: globalThis.fetch,
    });
    const error = await store.list().catch((error: unknown) => error);
    expect(error).toBeInstanceOf(StoreUnavailableError);
    expect(error).toMatchObject({
      message: 'OpenStudio could not read the response. Try again, or reload the page.',
      cause: { status, body, cause: expect.any(SyntaxError) },
    });
  },
);

it('keeps the last good folder warnings when a chart list has malformed search columns', async () => {
  const { meta } = chartFixture();
  const older = { ...meta, search: undefined };
  const invalid = { ...meta, search: { ...meta.search, columns: 'Year' } };
  const { store } = setup([
    Response.json({ charts: [older], misnamed: ['old.json'] }),
    Response.json({ charts: [older, invalid], misnamed: ['new.json'] }),
  ]);
  expect(await store.list()).toEqual([older]);
  await expect(store.list()).rejects.toMatchObject({
    name: 'StoreUnavailableError',
    message: 'OpenStudio could not read the chart list. Reload the page and try again.',
  });
  expect(store.folderProblems()).toEqual(['old.json']);
});

it.each([
  ['creation time', { createdAt: 1e20 }],
  ['edit time', { updatedAt: -1e20 }],
  ['deletion time', { deletedAt: -1e20 }],
  ['fractional revision', { revision: 1.5 }],
  ['negative revision', { revision: -1 }],
  ['unsafe revision', { revision: Number.MAX_SAFE_INTEGER + 1 }],
] as const)('refuses a chart list with an unusable %s', async (_, fields) => {
  const charts = [{ ...chartFixture().meta, ...fields }];
  const { store } = setup([Response.json({ charts, misnamed: [] })]);
  await expect(store.list({ includeDeleted: true })).rejects.toMatchObject({
    name: 'StoreUnavailableError',
    message: 'OpenStudio could not read the chart list. Reload the page and try again.',
  });
});

it('refuses non-text file names in a chart list', async () => {
  const { store } = setup([Response.json({ charts: [], misnamed: [null] })]);
  await expect(store.list()).rejects.toMatchObject({
    name: 'StoreUnavailableError',
    message: 'OpenStudio could not read the chart list. Reload the page and try again.',
  });
});

describe('chart responses', () => {
  const record = chartFixture();
  const invalidMeta = { ...record.meta, search: { ...record.meta.search, source: 42 } };
  const otherMeta = { ...record.meta, id: 'another-chart' };

  it.each([
    ['malformed metadata', { ...record, meta: invalidMeta }],
    ['the wrong chart', { ...record, meta: otherMeta }],
    ['a missing body', { meta: record.meta }],
    ['a null record', null],
  ])('refuses %s before reading private assistant state', async (_, response) => {
    const { store, requests } = setup([Response.json(response), Response.json(null)]);
    await expect(store.get(record.meta.id)).rejects.toMatchObject({
      name: 'StoreUnavailableError',
      message: 'OpenStudio could not read the chart. Reload the page and try again.',
    });
    expect(requests).toEqual(['https://studio.example.org/_studio/v1/charts/chart-1']);
  });

  const invalidReplies = [
    ['malformed metadata', invalidMeta],
    ['another chart’s metadata', otherMeta],
  ] as const;

  it.each(invalidReplies)('refuses %s on a metadata read', async (_, response) => {
    const { store } = setup([Response.json(response)]);
    await expect(store.getMeta(record.meta.id)).rejects.toMatchObject({
      name: 'StoreUnavailableError',
      message: 'OpenStudio could not read the chart metadata. Reload the page and try again.',
    });
  });

  it.each(invalidReplies)(
    'refuses %s before clearing private assistant state on save',
    async (_, response) => {
      const { store, requests } = setup([
        Response.json(response),
        new Response(null, { status: 204 }),
      ]);
      await expect(store.put({ ...record, assistant: null })).rejects.toMatchObject({
        name: 'StoreUnavailableError',
        message: 'OpenStudio could not read the chart metadata. Reload the page and try again.',
      });
      expect(requests).toEqual(['https://studio.example.org/_studio/v1/charts/chart-1']);
    },
  );
});

it('refuses to open the chart when its assistant GET fails, so a later save cannot clear the record', async () => {
  const record = chartFixture();
  network.use(
    studioRoute('http://127.0.0.1', ({ request }) => {
      return request.url.endsWith('/assistant')
        ? Response.json(
            { error: { code: 'internal', message: 'Private upstream sentence' } },
            { status: 500 },
          )
        : Response.json(record);
    }),
  );
  const store = createHttpStore('http://127.0.0.1', {
    fetch: globalThis.fetch,
    token: { currentToken: () => 'token', refreshToken: async () => null },
  });
  await expect(store.get(record.meta.id)).rejects.toBeInstanceOf(StoreUnavailableError);
});

it.each([
  [
    404,
    { error: { code: 'not_found', id: 'chart-1', message: 'Private upstream sentence' } },
    'ChartNotFoundError',
    {},
  ],
  // A conversation that exists but cannot be read is flagged, so the panel can say so.
  [
    200,
    { sendRows: 'Private malformed content' },
    'AssistantRecordError',
    { assistantUnreadable: true },
  ],
  [
    400,
    {
      error: {
        code: 'invalid_assistant',
        message: 'The saved conversation could not be read.',
        requestId: 'request-1',
      },
    },
    'AssistantRecordError',
    { assistantUnreadable: true },
  ],
] as const)(
  'opens the chart without assistant state when its GET returns %s and %j',
  async (status, body, errorClass, assistant) => {
    const record = chartFixture();
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnings.mockRestore());
    network.use(
      studioRoute('http://127.0.0.1', ({ request }) => {
        return request.url.endsWith('/assistant')
          ? Response.json(body, { status })
          : Response.json(record);
      }),
    );
    const store = createHttpStore('http://127.0.0.1', {
      fetch: globalThis.fetch,
      token: { currentToken: () => 'token', refreshToken: async () => null },
    });
    expect(await store.get(record.meta.id)).toEqual({ ...record, ...assistant });
    expect(warnings.mock.calls).toEqual([
      ['Could not read the chart assistant record.', { errorClass }],
    ]);
  },
);

it('a 401 with any body signs out every store call without refreshing the page tag', async () => {
  const record = chartFixture();
  const actions = [
    (store: ReturnType<typeof createHttpStore>) => store.list(),
    (store: ReturnType<typeof createHttpStore>) => store.get('chart-1'),
    (store: ReturnType<typeof createHttpStore>) => store.getMeta('chart-1'),
    (store: ReturnType<typeof createHttpStore>) => store.put(record),
    (store: ReturnType<typeof createHttpStore>) => store.delete('chart-1', 100),
    (store: ReturnType<typeof createHttpStore>) => store.restore('chart-1'),
    (store: ReturnType<typeof createHttpStore>) => store.purge(100),
    (store: ReturnType<typeof createHttpStore>) => store.getAssistant('chart-1'),
    (store: ReturnType<typeof createHttpStore>) => store.putAssistant('chart-1', null),
  ];
  for (const body of [null, 'not JSON', JSON.stringify({ error: { code: 'csrf' } })]) {
    const { store, requests } = setup(actions.map(() => new Response(body, { status: 401 })));
    for (const action of actions) {
      const error = await action(store).catch((error: unknown) => error);
      expect(error).toBeInstanceOf(SignedOutError);
      expect(error).toEqual(new SignedOutError('Signed out. Sign in again to save.'));
    }
    expect(requests).toEqual(
      [
        '/charts',
        '/charts/chart-1',
        '/charts/chart-1/meta',
        '/charts/chart-1',
        '/charts/chart-1?at=100',
        '/charts/chart-1/restore',
        '/purge',
        '/charts/chart-1/assistant',
        '/charts/chart-1/assistant',
      ].map((path) => `https://studio.example.org/_studio/v1${path}`),
    );
  }
});

it('a forbidden 403 preserves the refusal without refreshing or retrying', async () => {
  const { store, requests } = setup([
    Response.json(
      { error: { code: 'forbidden', message: 'Only admins can do this.' } },
      { status: 403 },
    ),
  ]);
  const error = await store.list().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(ForbiddenError);
  expect(error).toEqual(new ForbiddenError('Only admins can do this.'));
  expect(requests).toEqual(['https://studio.example.org/_studio/v1/charts']);
});

it('csrf and empty 403 bodies refresh the page tag and retry once', async () => {
  const record = chartFixture();
  for (const body of [JSON.stringify({ error: { code: 'csrf' } }), null]) {
    const { store, requests } = setup([
      new Response(body, { status: 403 }),
      Response.json({ charts: [record.meta], misnamed: [] }),
    ]);
    expect(await store.list()).toEqual([record.meta]);
    expect(requests).toEqual([
      'https://studio.example.org/_studio/v1/charts',
      './',
      'https://studio.example.org/_studio/v1/charts',
    ]);
  }
});

it('non-JSON and unknown-code 403 bodies use the csrf refresh path', async () => {
  for (const body of ['not JSON', JSON.stringify({ error: { code: 'other' } })]) {
    const { store, requests } = setup([
      new Response(body, { status: 403 }),
      Response.json({ charts: [], misnamed: [] }),
    ]);
    expect(await store.list()).toEqual([]);
    expect(requests).toEqual([
      'https://studio.example.org/_studio/v1/charts',
      './',
      'https://studio.example.org/_studio/v1/charts',
    ]);
  }
});

it('a second csrf 403 stops the store after one refresh', async () => {
  const { store, requests } = setup([
    Response.json({ error: { code: 'csrf' } }, { status: 403 }),
    Response.json({ error: { code: 'csrf' } }, { status: 403 }),
  ]);
  await expect(store.list()).rejects.toEqual(
    new StoreStoppedError('OpenStudio could not reconnect. Start it again, then reload the page.'),
  );
  expect(requests).toEqual([
    'https://studio.example.org/_studio/v1/charts',
    './',
    'https://studio.example.org/_studio/v1/charts',
  ]);
});

it('a csrf retry still distinguishes signed-out and forbidden responses', async () => {
  for (const status of [401, 403]) {
    const body = { error: { code: 'forbidden', message: 'Only admins can do this.' } };
    const { store, requests } = setup([
      Response.json({ error: { code: 'csrf' } }, { status: 403 }),
      Response.json(body, { status }),
    ]);
    const error = await store.list().catch((error: unknown) => error);
    expect(error).toBeInstanceOf(status === 401 ? SignedOutError : ForbiddenError);
    expect(error).toEqual(
      status === 401
        ? new SignedOutError('Signed out. Sign in again to save.')
        : new ForbiddenError('Only admins can do this.'),
    );
    expect(requests).toEqual([
      'https://studio.example.org/_studio/v1/charts',
      './',
      'https://studio.example.org/_studio/v1/charts',
    ]);
  }
});
