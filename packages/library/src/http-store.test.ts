import { expect, it, onTestFinished, vi } from 'vitest';
import { chartFixture } from '../test/chart-fixtures';
import { FOLDER_CHANGED_MESSAGE, StoreFolderChangedError, StoreUnavailableError } from './errors';
import { createHttpStore, type StoreToken } from './http-store';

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
  const store = createHttpStore('http://127.0.0.1', {
    token,
    fetch: async (input, init) => {
      const credential = new Headers(init?.headers).get('X-OpenStudio-Token');
      const path = String(input);
      requests.push({ path, token: credential });
      if (credential === 'expired') return new Response(null, { status: 403 });
      return Response.json(
        path.endsWith('/meta') ? record.meta : { charts: [record.meta], misnamed: [] },
      );
    },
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
  const store = createHttpStore('http://127.0.0.1', {
    token: {
      currentToken: () => 'expired',
      async refreshToken() {
        throw new StoreFolderChangedError();
      },
    },
    fetch: async () => new Response(null, { status: 403 }),
  });
  const error = await store.list().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(StoreFolderChangedError);
  expect(error).toEqual(new StoreFolderChangedError());
  expect(error).toHaveProperty('message', FOLDER_CHANGED_MESSAGE);
});

it.each([
  200, 502,
])('keeps the unreadable response body and status %s in the diagnostic cause', async (status) => {
  const body = '<html>Private proxy details</html>';
  const store = createHttpStore('http://127.0.0.1', {
    token: { currentToken: () => 'token', refreshToken: async () => null },
    fetch: async () => new Response(body, { status }),
  });
  const error = await store.list().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(StoreUnavailableError);
  expect(error).toMatchObject({
    message: 'OpenStudio could not read the response. Try again, or reload the page.',
    cause: { status, body, cause: expect.any(SyntaxError) },
  });
});

it('refuses to open the chart when its assistant GET fails, so a later save cannot clear the record', async () => {
  const record = chartFixture();
  const store = createHttpStore('http://127.0.0.1', {
    fetch: async (input) =>
      String(input).endsWith('/assistant')
        ? Response.json(
            { error: { code: 'internal', message: 'Private upstream sentence' } },
            { status: 500 },
          )
        : Response.json(record),
    token: { currentToken: () => 'token', refreshToken: async () => null },
  });
  await expect(store.get(record.meta.id)).rejects.toBeInstanceOf(StoreUnavailableError);
});

it.each([
  [
    404,
    { error: { code: 'not_found', id: 'chart-1', message: 'Private upstream sentence' } },
    'ChartNotFoundError',
  ],
  [200, { sendRows: 'Private malformed content' }, 'AssistantRecordError'],
])('opens the chart without assistant state when its GET returns %s and %j', async (status, body, errorClass) => {
  const record = chartFixture();
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warnings.mockRestore());
  const store = createHttpStore('http://127.0.0.1', {
    fetch: async (input) =>
      String(input).endsWith('/assistant')
        ? Response.json(body, { status })
        : Response.json(record),
    token: { currentToken: () => 'token', refreshToken: async () => null },
  });
  expect(await store.get(record.meta.id)).toEqual(record);
  expect(warnings.mock.calls).toEqual([
    ['Could not read the chart assistant record.', { errorClass }],
  ]);
});
