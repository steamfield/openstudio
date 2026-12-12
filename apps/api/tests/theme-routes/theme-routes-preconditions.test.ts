/** Covers theme route preconditions: shared writes, quoted zero, match headers and stale refusals. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { StaleThemeError } from '@openstudio/library/theme-errors';
import {
  bea,
  deps,
  fixture,
  put,
  record,
  refusal,
  signInMembers,
  stale,
} from './theme-routes.test-support';

beforeAll(signInMembers);
afterAll(() => deps.db.close());

test('members share theme writes, lists, reads, defaults and conditional deletion', async () => {
  const { request } = fixture();
  const created = await request('/themes/herald', put(undefined, { 'if-none-match': '*' }), bea);
  expect([created.status, await created.json()]).toEqual([200, record().meta]);
  const list = await request('/themes');
  expect([list.status, await list.json()]).toEqual([200, { themes: [record()] }]);
  const get = await request('/themes/herald');
  expect([get.status, await get.json()]).toEqual([200, record()]);
  const initial = await request('/theme-default');
  expect([initial.status, await initial.json()]).toEqual([200, { id: null }]);
  const set = await request('/theme-default', put({ id: 'herald' }), bea);
  expect([set.status, await set.text()]).toEqual([204, '']);
  const read = await request('/theme-default');
  expect([read.status, await read.json()]).toEqual([200, { id: 'herald' }]);
  const remove = await request('/themes/herald', {
    method: 'DELETE',
    headers: { 'if-match': '"1"' },
  });
  expect([remove.status, await remove.text()]).toEqual([204, '']);
  const empty = await request('/themes');
  expect([empty.status, await empty.json()]).toEqual([200, { themes: [] }]);
  const cleared = await request('/theme-default');
  expect([cleared.status, await cleared.json()]).toEqual([200, { id: null }]);
});

test('quoted zero on a missing theme and create-only on an existing theme return current metadata', async () => {
  const { request } = fixture();
  await refusal(await request('/themes/herald', put(undefined, { 'if-match': '"0"' })), 412, {
    code: 'stale_theme',
    message: stale,
    current: null,
  });
  const created = await request('/themes/herald', put());
  expect([created.status, await created.json()]).toEqual([200, record().meta]);
  await refusal(await request('/themes/herald', put(undefined, { 'if-none-match': '*' })), 412, {
    code: 'stale_theme',
    message: stale,
    current: record().meta,
  });
  await refusal(
    await request('/themes/herald', { method: 'DELETE', headers: { 'if-match': '"0"' } }),
    412,
    { code: 'stale_theme', message: stale, current: record().meta },
  );
  const overwrite = await request('/themes/herald', put());
  expect([overwrite.status, await overwrite.json()]).toEqual([
    200,
    { ...record().meta, revision: 2 },
  ]);
  const accepted = await request('/themes/herald', put(undefined, { 'if-match': '"2"' }));
  expect([accepted.status, await accepted.json()]).toEqual([
    200,
    { ...record().meta, revision: 3 },
  ]);
});

const invalidHeaders: { headers: Record<string, string>; path: string; message: string }[] = [
  {
    headers: { 'if-match': '"1"', 'if-none-match': '*' },
    path: 'header.if-none-match',
    message: 'Use either If-Match or If-None-Match, not both.',
  },
  ...['"x"', '*', '"-1"', '"1.5"', '"9007199254740992"'].map((match) => ({
    headers: { 'if-match': match },
    path: 'header.if-match',
    message: 'Expected a quoted revision such as "3".',
  })),
  {
    headers: { 'if-none-match': '"1"' },
    path: 'header.if-none-match',
    message: 'Expected * to create a new theme.',
  },
];

for (const { headers, path, message } of invalidHeaders) {
  test(`refuses malformed put preconditions ${JSON.stringify(headers)}`, async () => {
    const { request } = fixture();
    await refusal(await request('/themes/herald', put(undefined, headers)), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [{ path, message }],
    });
  });
}

for (const match of ['*', '"x"', '"-1"', '"1.5"']) {
  test(`refuses malformed delete precondition ${match}`, async () => {
    const { request } = fixture();
    await refusal(
      await request('/themes/herald', { method: 'DELETE', headers: { 'if-match': match } }),
      400,
      {
        code: 'bad_request',
        message: 'Invalid request.',
        issues: [{ path: 'header.if-match', message: 'Expected a quoted revision such as "3".' }],
      },
    );
  });
}

test('unconditional stale theme refusals are always 412', async () => {
  const { request } = fixture({
    ...createMemoryThemeStore(),
    put: async () => {
      throw new StaleThemeError(stale, null);
    },
  });
  await refusal(await request('/themes/herald', put()), 412, {
    code: 'stale_theme',
    message: stale,
    current: null,
  });
});

test('delete rejects create-only and conflicting precondition headers', async () => {
  const { request } = fixture();
  const cases: Record<string, string>[] = [
    { 'if-none-match': '*' },
    { 'if-none-match': '*', 'if-match': '"0"' },
  ];
  for (const headers of cases)
    await refusal(await request('/themes/herald', { method: 'DELETE', headers }), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
      issues: [
        {
          path: 'header.if-none-match',
          message: 'If-None-Match is not supported when deleting a theme.',
        },
      ],
    });
});
