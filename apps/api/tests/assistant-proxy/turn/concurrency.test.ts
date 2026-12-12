/** Checks per-member turn slots through admission, completion, provider failure and disconnect. */

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { readTurnFrames, type TurnFrame } from '@openstudio/assistant/proxy-wire';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';
import { until } from '../../helpers/until';
import { wireUpstreams } from '../../helpers/upstream.test-support';

const now = Date.UTC(2026, 11, 9);
const fake = fakeProvider();
const deps = accountsDeps({ now: () => now, connect: connectTo(fake) });
let bea: Browser;
const app = createApp({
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
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  bea = await signIn(deps, 'bea@example.org');
});
beforeEach(async () => {
  deps.db.run(
    'DELETE FROM setting; DELETE FROM assistant_usage; DELETE FROM provider_key; DELETE FROM model_allow',
  );
  deps.db.run("INSERT INTO setting VALUES ('assistant.enabled', '1')");
  deps.db
    .prepare("INSERT INTO model_allow VALUES ('openrouter', ?, 'Kimi', 2, 4, NULL, 0)")
    .run(kimi.model);
  const key = await deps.assistant.keyring.seal('openrouter', 'org-key');
  deps.db
    .prepare("INSERT INTO provider_key VALUES ('openrouter', 'Org', ?, ?, ?, NULL)")
    .run(key.nonce, key.ciphertext, now);
  fake.reset();
});
afterAll(async () => {
  await fake.close();
  deps.db.close();
});

/** Posts a configured turn without reading its response. */
function post(model = kimi.model) {
  return app.request(`${deps.site.origin}/_studio/v1/assistant/turn`, {
    method: 'POST',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: bea.cookie,
      'x-openstudio-token': bea.csrf,
      'x-request-id': 'concurrent',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      provider: 'openrouter',
      request: { model, system: '', messages: [], tools: [], maxTokens: 4096 },
    }),
  });
}
/** Starts a held provider turn and consumes its first text event. */
async function held() {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events
      .filter((e) => e.frame.includes('The title has been set'))
      .map((e) => e.frame),
    hold: true,
  });
  const response = await post();
  expect(response.status).toBe(200);
  if (!response.body) throw new Error('Missing held stream');
  const frames = readTurnFrames(response.body, 'openrouter', new AbortController().signal);
  expect(await frames.next()).toEqual({
    done: false,
    value: { type: 'text', delta: 'The title has been set' },
  });
  return frames;
}
/** Reads every frame from an ordinary completed turn. */
async function finish() {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events.map((e) => e.frame),
  });
  const response = await post();
  expect(response.status).toBe(200);
  if (!response.body) throw new Error('Missing complete stream');
  const events = await Array.fromAsync(
    readTurnFrames(response.body, 'openrouter', new AbortController().signal),
  );
  expect(events).toEqual([
    { type: 'text', delta: 'The title has been set' },
    { type: 'text', delta: ' to “Provider spike.”' },
    { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.000832 },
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

test('third in-flight turn is refused before any third provider request', async () => {
  const first = await held();
  const second = await held();
  let third: Response | undefined;
  try {
    third = await post();
    expect(third.status).toBe(429);
    expect(await third.json()).toEqual({
      error: {
        code: 'too_many_turns',
        message: 'You have two answers running. Wait for one to finish.',
        requestId: 'concurrent',
      },
    });
    expect(
      fake.requests.map(({ path, headers }) => ({ path, key: headers.authorization })),
    ).toEqual([
      { path: '/api/v1/chat/completions', key: 'Bearer org-key' },
      { path: '/api/v1/chat/completions', key: 'Bearer org-key' },
    ]);
  } finally {
    if (third?.body && !third.bodyUsed) await third.body.cancel();
    await stop(first);
    await stop(second);
  }
});

test('a completed turn frees its slot while another turn stays in flight', async () => {
  const first = await held();
  try {
    await finish();
    await finish();
  } finally {
    await stop(first);
  }
});

for (const ending of ['admission failure', 'provider error', 'abort'] as const) {
  test(`${ending} frees its turn slot`, async () => {
    if (ending === 'admission failure') {
      for (let attempt = 0; attempt < 2; attempt++) {
        const refused = await post('unlisted');
        expect(refused.status).toBe(400);
        expect(await refused.json()).toEqual({
          error: {
            code: 'model_not_allowed',
            message: "This server doesn't offer unlisted. Choose another model.",
            requestId: 'concurrent',
            issues: [
              {
                path: 'json.request.model',
                message: "This server doesn't offer unlisted. Choose another model.",
              },
            ],
          },
        });
      }
    } else if (ending === 'provider error') {
      fake.enqueue('/api/v1/chat/completions', {
        status: 401,
        json: { error: { message: 'key refused' } },
      });
      const response = await post();
      if (!response.body) throw new Error('Missing error stream');
      expect(
        await Array.fromAsync(
          readTurnFrames(response.body, 'openrouter', new AbortController().signal),
        ),
      ).toEqual([
        {
          type: 'error',
          kind: 'organization',
          message: "OpenRouter refused this server's key. Ask an admin to check it.",
        },
      ]);
    } else {
      const stopped = await held();
      await stop(stopped);
      await until(
        'aborted turn charged',
        () => deps.db.query('SELECT turns FROM assistant_usage').get() !== null,
      );
    }
    const first = await held();
    try {
      const second = await held();
      await stop(second);
    } finally {
      await stop(first);
    }
  });
}

/** Waits for a held turn's abort accounting before another scenario changes its database. */
async function stop(frames: AsyncGenerator<TurnFrame>): Promise<void> {
  const turns = () =>
    deps.db
      .query<{ turns: number }, []>('SELECT COALESCE(SUM(turns), 0) AS turns FROM assistant_usage')
      .get()?.turns ?? 0;
  const before = turns();
  await frames.return(undefined);
  await until('stopped turn charged', () => turns() > before);
}

wireUpstreams();
