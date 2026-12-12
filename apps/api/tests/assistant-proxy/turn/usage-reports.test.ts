/** Covers the member and admin weekly usage reports: totals, ordering, removed members and past weeks. */

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import kimi from '@openstudio/assistant/test/recordings/openrouter/sdk-kimi-k3.1-pro-reasoning.json';
import { addMember } from '../../helpers/accounts';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import {
  ada,
  bea,
  deps,
  emptyReport,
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

wireUpstreams();
