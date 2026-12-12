/** Covers weekly spend limits for assistant turns: admission, member overrides, UTC week boundaries and concurrent turns. */

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import {
  bea,
  completed,
  deps,
  emptyReport,
  enqueue,
  monday,
  nextMonday,
  request,
  seedUsage,
  setupUsage,
  spend,
  teardownUsage,
} from './usage.test-support';

let now = monday + 2 * 86400000;
beforeAll(() => setupUsage(() => now));
beforeEach(async () => {
  now = monday + 2 * 86400000;
  await seedUsage(now);
});
afterAll(teardownUsage);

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
      message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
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
      message: "You've used this week's assistant budget. It resets Monday 00:00 UTC.",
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

wireUpstreams();
