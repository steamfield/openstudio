/** Shared accounts workspace, fake provider and report helpers for the assistant usage tests. */
import { expect } from 'bun:test';
import { readTurnFrames } from '@openstudio/assistant/proxy-wire';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { recordUsage } from '../../../src/assistant-proxy/usage';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';

export const monday = Date.UTC(2026, 11, 7);

export const nextMonday = Date.UTC(2026, 11, 14);

/** Fetches a member report or posts one configured turn through createApp. */
export function request(path: string, browser = bea, turn = false) {
  return app.request(`${deps.site.origin}/_studio/v1${path}`, {
    method: turn ? 'POST' : 'GET',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: browser.cookie,
      'x-openstudio-token': browser.csrf,
      'x-request-id': 'usage',
      'content-type': 'application/json',
    },
    ...(turn
      ? {
          body: JSON.stringify({
            provider: 'openrouter',
            request: { model: kimi.model, system: '', messages: [], tools: [], maxTokens: 4096 },
          }),
        }
      : {}),
  });
}

/** Queues a recorded text response for an admitted turn. */
export function enqueue() {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events.map((e) => e.frame),
  });
}

/** Drains an admitted turn and checks its complete event list. */
export async function completed(response: Response) {
  expect(response.status).toBe(200);
  if (!response.body) throw new Error('Missing turn stream');
  expect(
    await Array.fromAsync(
      readTurnFrames(response.body, 'openrouter', new AbortController().signal),
    ),
  ).toEqual([
    { type: 'text', delta: 'The title has been set' },
    { type: 'text', delta: ' to “Provider spike.”' },
    { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.31 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'openrouter',
        message: {
          role: 'assistant',
          content: 'The title has been set to “Provider spike.”',
          reasoning:
            'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.',
          reasoning_details: [
            {
              type: 'reasoning.text',
              text: 'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.',
              format: 'unknown',
              index: 0,
            },
          ],
        },
      },
    },
  ]);
}

/** Records a priced event through the sole usage writer. */
export function spend(userId: string, at: number, costMicros: number, model = kimi.model) {
  recordUsage(deps.db, {
    userId,
    at,
    costMicros,
    provider: 'openrouter',
    model,
    inputTokens: 10,
    outputTokens: 20,
  });
}

/** Checks the complete weekly report for a member with no current spend. */
export function emptyReport(limitUsd: number | null, start = monday) {
  return {
    weekStart: start,
    resetsAt: start + 7 * 86400000,
    spentUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    turns: 0,
    limitUsd,
    models: [],
  };
}

export let fake: ReturnType<typeof fakeProvider>;
export let deps: ReturnType<typeof accountsDeps>;
export let app: ReturnType<typeof createApp>;
export let bea: Browser;
export let ada: Browser;

/** Builds the accounts workspace, fake provider and signed-in members for one test file. */
export async function setupUsage(now: () => number) {
  fake = fakeProvider();
  deps = accountsDeps({ now, connect: connectTo(fake) });
  app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    folder: '/charts',
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    store: createMemoryStore(),
    logger: createLogger('silent'),
  });
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  bea = await signIn(deps, 'bea@example.org');
  ada = await signIn(deps, 'ada@example.org');
}

/** Clears and reseeds settings, the allowed model and the provider key before each test. */
export async function seedUsage(at: number) {
  deps.db.run(
    'DELETE FROM setting; DELETE FROM model_allow; DELETE FROM provider_key; DELETE FROM assistant_usage; DELETE FROM assistant_limit',
  );
  deps.db.run(
    "INSERT INTO setting VALUES ('assistant.enabled', '1'), ('assistant.defaultWeeklyMicros', '1000000')",
  );
  deps.db
    .prepare("INSERT INTO model_allow VALUES ('openrouter', ?, 'Kimi', 950, 125, NULL, 0)")
    .run(kimi.model);
  const key = await deps.assistant.keyring.seal('openrouter', 'org-key');
  deps.db
    .prepare("INSERT INTO provider_key VALUES ('openrouter', 'Org', ?, ?, ?, NULL)")
    .run(key.nonce, key.ciphertext, at);
  fake.requests.length = 0;
}

/** Closes the fake provider and the workspace database after a test file. */
export async function teardownUsage() {
  await fake.close();
  deps.db.close();
}
