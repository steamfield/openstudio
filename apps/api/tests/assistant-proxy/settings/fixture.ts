/** Supplies real accounts servers and exact response assertions for assistant settings tests. */
import { expect } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import type { AllowedModel } from '../../../src/schemas/assistant';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';

/** A fixed clock value for credential metadata. */
export const NOW = Date.now();
/** A credential long enough to expose its last four characters. */
export const KEY = 'sk-organization-test-3f9a';
/** The complete default policy accepted by the server. */
export const POLICY = {
  enabled: false,
  sendRows: true,
  ownKeys: true,
  defaultModel: null,
  defaultWeeklyLimitUsd: null,
};
/** The complete default administrator view. */
export const DEFAULTS = { ...POLICY, keys: [], models: [], limits: [] };
/** Two allowed models from different providers with complete billing metadata. */
export const MODELS: AllowedModel[] = [
  {
    provider: 'openrouter',
    id: 'vendor/fit',
    label: 'Fit',
    pricing: { input: 0.3, output: 1.5 },
    contextLength: 128000,
  },
  {
    provider: 'anthropic',
    id: 'claude-sonnet-5-5',
    label: 'Sonnet',
    pricing: { input: 2, output: 10 },
    contextLength: null,
  },
];

/** Builds a real accounts server with Ada and Bea and a socket-backed provider.
 * @throws Propagates setup, sign-in and socket failures.
 */
export async function fixture() {
  const fake = fakeProvider();
  const deps = accountsDeps({ connect: connectTo(fake), now: () => NOW });
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const ada = await signIn(deps, 'ada@example.org');
  const bea = await signIn(deps, 'bea@example.org');
  const records: unknown[] = [];
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: '',
    folder: '/charts',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('info', {
      write: (line: string) => {
        records.push(JSON.parse(line));
      },
    }),
  });
  return {
    deps,
    fake,
    ada,
    bea,
    app,
    records,
    request(path: string, method = 'GET', body?: unknown, browser: Browser = ada) {
      const headers = new Headers({
        host: deps.site.host,
        origin: deps.site.origin,
        cookie: browser.cookie,
        'x-openstudio-token': browser.csrf,
        'x-request-id': 'assistant-test',
      });
      if (body !== undefined) headers.set('content-type', 'application/json');
      return app.request(`${deps.site.origin}/_studio/v1${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    },
    async close() {
      await fake.close();
      deps.db.close();
    },
  };
}

/** The server fixture's public test interface. */
export type Fixture = Awaited<ReturnType<typeof fixture>>;

/** Asserts a complete response body and its status.
 * @throws Assertion failures when the response differs.
 */
export async function success(response: Response, body: unknown, status = 200) {
  expect([response.status, status === 204 ? await response.text() : await response.json()]).toEqual(
    [status, body],
  );
}

/** Asserts an exact typed refusal including field issues and request id.
 * @throws Assertion failures when the response differs.
 */
export async function refusal(
  response: Response,
  status: number,
  code: string,
  detail: string | { message: string; issues: { path: string; message: string }[] },
) {
  const { message, issues } =
    typeof detail === 'string' ? { message: detail, issues: undefined } : detail;
  await success(
    response,
    { error: { code, message, requestId: 'assistant-test', ...(issues ? { issues } : {}) } },
    status,
  );
}

/** Asserts the complete field-specific assistant validation refusal.
 * @throws Assertion failures when the response differs.
 */
export async function invalid(response: Response, path: string, message: string) {
  await refusal(response, 400, 'invalid_input', { message: message, issues: [{ path, message }] });
}

/** Stores a verified OpenRouter key through the real HTTP endpoint.
 * @throws Assertion failures or request failures.
 */
export async function putKey(f: Fixture, key = KEY) {
  f.fake.enqueue('/api/v1/key', { status: 200, json: { data: {} } });
  const info = {
    provider: 'openrouter',
    label: key.trim().length < 12 ? '••••' : `••••${key.trim().slice(-4)}`,
    updatedAt: NOW,
    readable: true,
  };
  await success(await f.request('/admin/assistant/keys/openrouter', 'PUT', { key }), info);
  return info;
}
