/** Covers weekly accounting, limit transitions and complete member and workspace reports. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { readTurnFrames } from '@openstudio/assistant/proxy-wire';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { recordUsage } from '../../../src/assistant-proxy/usage';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';

const monday = Date.UTC(2026, 11, 7);
const nextMonday = Date.UTC(2026, 11, 14);
let now = monday + 2 * 86400000;
const fake = fakeProvider();
const deps = accountsDeps({ now: () => now, connect: connectTo(fake) });
let bea: Browser;
let ada: Browser;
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
  ada = await signIn(deps, 'ada@example.org');
});
beforeEach(async () => {
  now = monday + 2 * 86400000;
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
    .run(key.nonce, key.ciphertext, now);
  fake.requests.length = 0;
});
afterAll(async () => {
  await fake.close();
  deps.db.close();
});

/** Fetches a member report or posts one configured turn through createApp. */
function request(path: string, browser = bea, turn = false) {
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
function enqueue() {
  fake.enqueue('/api/v1/chat/completions', {
    frames: kimi.exchanges[1].events.map((e) => e.frame),
  });
}
/** Drains an admitted turn and checks its complete event list. */
async function completed(response: Response) {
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
function spend(userId: string, at: number, costMicros: number, model = kimi.model) {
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
function emptyReport(limitUsd: number | null, start = monday) {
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

test('a turn under the limit may finish at $1.30, the next is refused, and Monday resets admission', async () => {
  spend(bea.member.id, now, 990000);
  enqueue();
  await completed(await request('/assistant/turn', bea, true));
  expect(await (await request('/me/assistant-usage')).json()).toEqual({
    weekStart: monday,
    resetsAt: nextMonday,
    spentUsd: 1.3,
    inputTokens: 330,
    outputTokens: 68,
    turns: 2,
    limitUsd: 1,
    models: [
      {
        provider: 'openrouter',
        model: kimi.model,
        spentUsd: 1.3,
        inputTokens: 330,
        outputTokens: 68,
        turns: 2,
      },
    ],
  });
  const refused = await request('/assistant/turn', bea, true);
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({
    error: {
      code: 'over_limit',
      requestId: 'usage',
      message:
        "You've reached your weekly assistant limit of $1.00. It resets Monday at 00:00 UTC.",
    },
  });
  now = nextMonday;
  expect(await (await request('/me/assistant-usage')).json()).toEqual(emptyReport(1, nextMonday));
  enqueue();
  await completed(await request('/assistant/turn', bea, true));
});

test('unlimited member override beats a zero default and deleting it restores the default', async () => {
  deps.db.run("UPDATE setting SET value = '0' WHERE key = 'assistant.defaultWeeklyMicros'");
  deps.db.prepare('INSERT INTO assistant_limit VALUES (?, NULL)').run(bea.member.id);
  spend(bea.member.id, now, 5000000);
  enqueue();
  await completed(await request('/assistant/turn', bea, true));
  deps.db.prepare('DELETE FROM assistant_limit WHERE userId = ?').run(bea.member.id);
  const response = await request('/assistant/turn', bea, true);
  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({
    error: {
      code: 'over_limit',
      requestId: 'usage',
      message:
        "You've reached your weekly assistant limit of $0.00. It resets Monday at 00:00 UTC.",
    },
  });
});

test('usage at Sunday end and Monday start belongs to separate UTC weeks', async () => {
  now = nextMonday - 1;
  enqueue();
  await completed(await request('/assistant/turn', bea, true));
  expect(await (await request('/me/assistant-usage')).json()).toEqual({
    weekStart: monday,
    resetsAt: nextMonday,
    spentUsd: 0.31,
    inputTokens: 320,
    outputTokens: 48,
    turns: 1,
    limitUsd: 1,
    models: [
      {
        provider: 'openrouter',
        model: kimi.model,
        spentUsd: 0.31,
        inputTokens: 320,
        outputTokens: 48,
        turns: 1,
      },
    ],
  });
  now = nextMonday;
  expect(await (await request('/me/assistant-usage')).json()).toEqual(emptyReport(1, nextMonday));
  enqueue();
  await completed(await request('/assistant/turn', bea, true));
  expect(deps.db.query('SELECT * FROM assistant_usage ORDER BY day').all()).toEqual([
    {
      userId: bea.member.id,
      day: nextMonday - 86400000,
      provider: 'openrouter',
      model: kimi.model,
      inputTokens: 320,
      outputTokens: 48,
      costMicros: 310000,
      turns: 1,
    },
    {
      userId: bea.member.id,
      day: nextMonday,
      provider: 'openrouter',
      model: kimi.model,
      inputTokens: 320,
      outputTokens: 48,
      costMicros: 310000,
      turns: 1,
    },
  ]);
});

test('member report sums two models across days, sorts spend then name and isolates Ada', async () => {
  deps.db.prepare('INSERT INTO assistant_limit VALUES (?, 5000000)').run(bea.member.id);
  spend(bea.member.id, monday, 100000, 'zebra');
  spend(bea.member.id, now, 200000, 'zebra');
  spend(bea.member.id, now, 300000, 'alpha');
  spend(bea.member.id, monday - 1, 9000000);
  expect(await (await request('/me/assistant-usage')).json()).toEqual({
    weekStart: monday,
    resetsAt: nextMonday,
    spentUsd: 0.6,
    inputTokens: 30,
    outputTokens: 60,
    turns: 3,
    limitUsd: 5,
    models: [
      {
        provider: 'openrouter',
        model: 'alpha',
        spentUsd: 0.3,
        inputTokens: 10,
        outputTokens: 20,
        turns: 1,
      },
      {
        provider: 'openrouter',
        model: 'zebra',
        spentUsd: 0.3,
        inputTokens: 20,
        outputTokens: 40,
        turns: 2,
      },
    ],
  });
  expect(await (await request('/me/assistant-usage', ada)).json()).toEqual(emptyReport(1));
});

test('admin report includes current zero-spend members and removed members with spend', async () => {
  deps.db.prepare('INSERT INTO assistant_limit VALUES (?, 5000000)').run(bea.member.id);
  const former = await addMember(deps, { name: 'Cora', email: 'cora@example.org' });
  spend(former.id, now, 200000);
  deps.db.prepare('DELETE FROM user WHERE id = ?').run(former.id);
  spend(bea.member.id, now, 400000);
  const response = await request('/admin/assistant/usage', ada);
  expect(response.status).toBe(200);
  const expected = {
    weekStart: monday,
    resetsAt: nextMonday,
    members: [
      {
        memberId: bea.member.id,
        name: 'Bea',
        current: true,
        limitUsd: 5,
        limitSource: 'member',
        spentUsd: 0.4,
        inputTokens: 10,
        outputTokens: 20,
        turns: 1,
        models: [
          {
            provider: 'openrouter',
            model: kimi.model,
            spentUsd: 0.4,
            inputTokens: 10,
            outputTokens: 20,
            turns: 1,
          },
        ],
      },
      {
        memberId: former.id,
        name: 'Former member',
        current: false,
        limitUsd: null,
        limitSource: 'default',
        spentUsd: 0.2,
        inputTokens: 10,
        outputTokens: 20,
        turns: 1,
        models: [
          {
            provider: 'openrouter',
            model: kimi.model,
            spentUsd: 0.2,
            inputTokens: 10,
            outputTokens: 20,
            turns: 1,
          },
        ],
      },
      {
        memberId: ada.member.id,
        name: 'Ada',
        current: true,
        limitUsd: 1,
        limitSource: 'default',
        spentUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        turns: 0,
        models: [],
      },
    ],
  };
  expect(await response.json()).toEqual(expected);
  expect(await (await request(`/admin/assistant/usage?week=${monday}`, ada)).json()).toEqual(
    expected,
  );
  const denied = await request('/admin/assistant/usage');
  expect(denied.status).toBe(403);
  expect(await denied.json()).toEqual({
    error: { code: 'forbidden', message: 'Your role does not allow this.', requestId: 'usage' },
  });
});

for (const [week, path, message] of [
  ['Tuesday', 'week', 'Choose a week starting Monday 00:00 UTC.'],
  ['text', 'query.week', 'Invalid input: expected number, received NaN'],
  ['-1', 'query.week', 'Too small: expected number to be >=0'],
] as const)
  test(`admin refuses week ${week}`, async () => {
    const value = week === 'Tuesday' ? String(monday + 86400000) : week;
    const response = await request(`/admin/assistant/usage?week=${value}`, ada);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        code: week === 'Tuesday' ? 'invalid_input' : 'bad_request',
        message: week === 'Tuesday' ? message : 'Invalid request.',
        requestId: 'usage',
        issues: [{ path, message }],
      },
    });
  });

test('two concurrent turns just under the limit both run and both add usage', async () => {
  spend(bea.member.id, now, 990000);
  enqueue();
  enqueue();
  const responses = await Promise.all([
    request('/assistant/turn', bea, true),
    request('/assistant/turn', bea, true),
  ]);
  await Promise.all(responses.map(completed));
  expect(deps.db.query('SELECT * FROM assistant_usage').all()).toEqual([
    {
      userId: bea.member.id,
      day: now,
      provider: 'openrouter',
      model: kimi.model,
      inputTokens: 650,
      outputTokens: 116,
      costMicros: 1610000,
      turns: 3,
    },
  ]);
});

test('model spend sorts before name and totals preserve integer microdollar precision', async () => {
  spend(bea.member.id, now, 100000, 'alpha');
  spend(bea.member.id, now, 200000, 'zebra');
  expect(await (await request('/me/assistant-usage')).json()).toEqual({
    weekStart: monday,
    resetsAt: nextMonday,
    spentUsd: 0.3,
    inputTokens: 20,
    outputTokens: 40,
    turns: 2,
    limitUsd: 1,
    models: [
      {
        provider: 'openrouter',
        model: 'zebra',
        spentUsd: 0.2,
        inputTokens: 10,
        outputTokens: 20,
        turns: 1,
      },
      {
        provider: 'openrouter',
        model: 'alpha',
        spentUsd: 0.1,
        inputTokens: 10,
        outputTokens: 20,
        turns: 1,
      },
    ],
  });
});

for (const path of ['/me/assistant-usage', '/admin/assistant/usage']) {
  test(`${path} refuses unknown query keys`, async () => {
    const response = await request(`${path}?extra=1`, ada);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        code: 'bad_request',
        message: 'Invalid request.',
        requestId: 'usage',
        issues: [{ path: 'query', message: 'Unrecognized key: "extra"' }],
      },
    });
  });
}

test('admin previous Monday query returns that whole week including Sunday spend', async () => {
  spend(bea.member.id, monday - 1, 9000000);
  spend(bea.member.id, now, 100000);
  const response = await request(`/admin/assistant/usage?week=${monday - 7 * 86400000}`, ada);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    weekStart: monday - 7 * 86400000,
    resetsAt: monday,
    members: [
      {
        memberId: bea.member.id,
        name: 'Bea',
        current: true,
        limitUsd: 1,
        limitSource: 'default',
        spentUsd: 9,
        inputTokens: 10,
        outputTokens: 20,
        turns: 1,
        models: [
          {
            provider: 'openrouter',
            model: kimi.model,
            spentUsd: 9,
            inputTokens: 10,
            outputTokens: 20,
            turns: 1,
          },
        ],
      },
      {
        memberId: ada.member.id,
        name: 'Ada',
        current: true,
        limitUsd: 1,
        limitSource: 'default',
        spentUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        turns: 0,
        models: [],
      },
    ],
  });
});

test('former members with equal spend sort by member id after name', async () => {
  spend('former-Z', now, 100000);
  spend('former-a', now, 100000);
  const response = await request('/admin/assistant/usage', ada);
  expect(await response.json()).toEqual({
    weekStart: monday,
    resetsAt: nextMonday,
    members: [
      ...['former-a', 'former-Z'].map((memberId) => ({
        memberId,
        name: 'Former member',
        current: false,
        limitUsd: null,
        limitSource: 'default',
        spentUsd: 0.1,
        inputTokens: 10,
        outputTokens: 20,
        turns: 1,
        models: [
          {
            provider: 'openrouter',
            model: kimi.model,
            spentUsd: 0.1,
            inputTokens: 10,
            outputTokens: 20,
            turns: 1,
          },
        ],
      })),
      {
        memberId: ada.member.id,
        name: 'Ada',
        current: true,
        limitUsd: 1,
        limitSource: 'default',
        spentUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        turns: 0,
        models: [],
      },
      {
        memberId: bea.member.id,
        name: 'Bea',
        current: true,
        limitUsd: 1,
        limitSource: 'default',
        spentUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        turns: 0,
        models: [],
      },
    ],
  });
});
