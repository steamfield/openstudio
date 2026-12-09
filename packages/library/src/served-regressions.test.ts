/** Exercises accounts access refusals through the HTTP store. */
import { expect, it } from 'vitest';
import { chartFixture } from '../test/chart-fixtures';
import { ForbiddenError, SignedOutError, StoreStoppedError } from './errors';
import { createHttpStore } from './http-store';

function setup(responses: Response[]) {
  const requests: string[] = [];
  let credential = 'expired';
  const network: typeof fetch = async (input) => {
    requests.push(String(input));
    if (String(input) === './') return new Response('refreshed');
    const response = responses.shift();
    if (!response) throw new Error('Unexpected request.');
    return response;
  };
  const store = createHttpStore('https://studio.example.org', {
    fetch: network,
    token: {
      currentToken: () => credential,
      async refreshToken() {
        credential = await (await network('./')).text();
        return credential;
      },
    },
  });
  return { store, requests };
}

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
