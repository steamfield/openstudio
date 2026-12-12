/** Shared accounts workspace, request fixture and theme record builders for the theme route tests. */
import { expect } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import type { ThemeRecord, ThemeStore } from '@openstudio/library/theme-types';
import { createApp } from '../../src/app';
import { ErrorEnvelope } from '../../src/errors';
import { createLogger } from '../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../helpers/accounts';

/** Creates an isolated workspace and sends requests as a signed-in member. */
export function fixture(themes: ThemeStore = createMemoryThemeStore()) {
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    themes,
    store: createMemoryStore(),
    folder: '/charts',
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const request = (path: string, init: RequestInit = {}, browser = ada) => {
    const headers = new Headers({
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: browser.cookie,
      'x-openstudio-token': browser.csrf,
      'x-request-id': 'theme-test',
    });
    new Headers(init.headers).forEach((value, name) => {
      headers.set(name, value);
    });
    return app.request(
      `${deps.site.origin}${path.startsWith('/_studio') || path === '/openapi.json' ? path : `/_studio/v1${path}`}`,
      { ...init, headers },
    );
  };
  return { request, themes };
}

/** A valid serialized theme and the metadata the store derives from it. */
export function record(id = 'herald', assetIds: string[] = []): ThemeRecord {
  return {
    meta: {
      id,
      name: 'Herald',
      revision: 1,
      updatedAt: 100,
      status: 'ok',
      assetIds,
      editable: true,
    },
    body: JSON.stringify({
      format: 'openstudio-theme',
      version: 1,
      id,
      name: 'Herald',
      config: {},
      footer: { attribution: true },
      fonts: assetIds.map((assetId) => ({
        family: 'Herald Sans',
        weight: '400',
        style: 'normal',
        assetId,
      })),
    }),
  };
}

/** Builds a JSON write without supplying implicit preconditions. */
export function put(
  value: unknown = { body: record().body, updatedAt: 100 },
  headers: Record<string, string> = {},
): RequestInit {
  return {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(value),
  };
}

/** Asserts the complete safe error envelope, including stable request attribution. */
export async function refusal(
  response: Response,
  status: number,
  error: Omit<ErrorEnvelope['error'], 'requestId'>,
) {
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    status,
    { error: { ...error, requestId: 'theme-test' } },
  ]);
}

export const stale = 'This theme was changed in another tab.';

export const missingFont =
  'This theme uses a font file that is no longer stored. Upload the font again.';

export const reserved = 'Built-in themes cannot be changed. Duplicate this one to edit it.';

export let deps: ReturnType<typeof accountsDeps>;
export let ada: Browser;
export let bea: Browser;

/** Creates the accounts workspace for one test file and signs in its two members. */
export async function signInMembers() {
  deps = accountsDeps();
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  ada = await signIn(deps, 'ada@example.org');
  bea = await signIn(deps, 'bea@example.org');
}
