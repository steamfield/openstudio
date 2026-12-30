/** Covers explicit unlimited overrides, restoring defaults and member lifetime. */

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { weeklyLimit } from '../../../src/assistant-proxy/store';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import { DEFAULTS, type Fixture, fixture, invalid, POLICY, refusal, success } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(async () => {
  await f.close();
});

test('member limits can be unlimited and deletion restores the default', async () => {
  const memberId = f.bea.member.id;
  const path = `/admin/assistant/limits/${memberId}`;
  const policy = { ...POLICY, defaultWeeklyLimitUsd: 25 };
  await success(await f.request('/admin/assistant', 'PUT', policy), { ...DEFAULTS, ...policy });
  await success(await f.request(path, 'PUT', { weeklyUsd: 10 }), { memberId, weeklyUsd: 10 });
  await success(await f.request('/admin/assistant'), {
    ...DEFAULTS,
    ...policy,
    limits: [{ memberId, weeklyUsd: 10 }],
  });
  await success(await f.request(path, 'PUT', { weeklyUsd: null }), { memberId, weeklyUsd: null });
  await success(await f.request('/admin/assistant'), {
    ...DEFAULTS,
    ...policy,
    limits: [{ memberId, weeklyUsd: null }],
  });
  expect(weeklyLimit(f.deps.db, memberId)).toEqual({ micros: null, source: 'member' });
  await success(await f.request(path, 'DELETE'), '', 204);
  expect(f.deps.db.query('SELECT * FROM assistant_limit').all()).toEqual([]);
  expect(weeklyLimit(f.deps.db, memberId)).toEqual({ micros: 25_000_000, source: 'default' });
  await refusal(await f.request(path, 'DELETE'), 404, 'not_found', 'Resource not found.');
  await success(await f.request('/admin/assistant'), { ...DEFAULTS, ...policy });
});

test('unknown members cannot have limits set or cleared', async () => {
  await refusal(
    await f.request('/admin/assistant/limits/never-issued', 'PUT', { weeklyUsd: 10 }),
    404,
    'not_found',
    'That member is no longer on this server.',
  );
  await refusal(
    await f.request('/admin/assistant/limits/never-issued', 'DELETE'),
    404,
    'not_found',
    'Resource not found.',
  );
  expect(f.deps.db.query('SELECT * FROM assistant_limit').all()).toEqual([]);
});

test('removing a member cascades their limit override', async () => {
  const memberId = f.bea.member.id;
  await success(await f.request(`/admin/assistant/limits/${memberId}`, 'PUT', { weeklyUsd: 10 }), {
    memberId,
    weeklyUsd: 10,
  });
  await success(await f.request(`/admin/members/${memberId}`, 'DELETE'), '', 204);
  expect(f.deps.db.query('SELECT * FROM assistant_limit').all()).toEqual([]);
  await success(await f.request('/admin/assistant'), DEFAULTS);
});

test.each([
  [25.555, 'Use at most two decimal places for cents, such as 25.50.'],
  [-1, 'Enter a weekly limit between $0 and $1,000,000.'],
  [1_000_001, 'Enter a weekly limit between $0 and $1,000,000.'],
] as const)(
  'invalid member weekly limit %s leaves the override absent',
  async (weeklyUsd, message) => {
    await invalid(
      await f.request(`/admin/assistant/limits/${f.bea.member.id}`, 'PUT', { weeklyUsd }),
      'weeklyUsd',
      message,
    );
    await success(await f.request('/admin/assistant'), DEFAULTS);
  },
);

test.each([0, 0.29, 1_000_000])(
  'member limit accepts whole cents at %s dollars',
  async (weeklyUsd) => {
    const memberId = f.bea.member.id;
    await success(await f.request(`/admin/assistant/limits/${memberId}`, 'PUT', { weeklyUsd }), {
      memberId,
      weeklyUsd,
    });
    await success(await f.request('/admin/assistant'), {
      ...DEFAULTS,
      limits: [{ memberId, weeklyUsd }],
    });
  },
);

wireUpstreams();
