/** Setup page behavior through the real accounts router and password service. */
import { expect, test } from 'bun:test';
import { listMembers } from '../../src/accounts/users';
import { PASSWORD, SETUP_CODE } from '../helpers/accounts';
import { expectPage, expectSignedIn, pages, setupHtml } from './fixtures';

const values = {
  code: SETUP_CODE,
  name: 'Ada',
  email: 'ada@example.org',
  password: PASSWORD,
  workspace: 'Metro Desk',
};

test('setup GET shows the complete form without creating a code or admin', async () => {
  const f = await pages({ setup: false });
  f.deps.setupFile.contents = null;
  await expectPage(await f.get('/setup'), 200, setupHtml());
  expect([f.deps.setupFile.contents, listMembers(f.deps.db)]).toEqual([null, []]);
});

test('wrong setup code preserves typed text and clears both secrets', async () => {
  const f = await pages({ setup: false });
  await expectPage(
    await f.post('/setup', { ...values, code: 'wrong' }),
    400,
    setupHtml({
      values,
      field: 'code',
      message:
        'That setup code doesn&#39;t match. Use the code in the server log or in .openstudio/setup-code.',
    }),
  );
  expect(listMembers(f.deps.db)).toEqual([]);
});

test.each([
  ['name', '', 'Enter a name.'],
  ['email', 'wrong', 'Enter an email address like dana@example.org.'],
  ['password', '', 'Use a password of at least 12 characters.'],
  ['workspace', '', 'Name the workspace, such as &quot;Metro Desk&quot;.'],
])('setup reports invalid %s beside the field', async (field, value, message) => {
  const f = await pages({ setup: false });
  const submitted = { ...values, [field]: value };
  await expectPage(
    await f.post('/setup', submitted),
    400,
    setupHtml({ values: submitted, field, message }),
  );
  expect(listMembers(f.deps.db)).toEqual([]);
});

test('setup creates an admin, signs in and redirects a second POST to sign-in', async () => {
  const f = await pages({ setup: false });
  await expectSignedIn(f, await f.post('/setup', { ...values, next: '#/ignored' }), '/', {
    name: 'Ada',
    email: 'ada@example.org',
    role: 'admin',
  });
  expect(listMembers(f.deps.db)).toEqual([
    {
      id: expect.any(String),
      name: 'Ada',
      email: 'ada@example.org',
      role: 'admin',
      createdAt: expect.any(Number),
      lastActiveAt: expect.any(Number),
    },
  ]);
  expect(f.deps.setupFile.contents).toBeNull();
  const again = await f.post('/setup', values);
  expect([
    again.status,
    again.headers.get('location'),
    again.headers.get('set-cookie'),
    await again.text(),
  ]).toEqual([303, '/sign-in', null, '']);
});

test('missing setup fields re-render with the setup code refusal', async () => {
  const f = await pages({ setup: false });
  await expectPage(
    await f.post('/setup'),
    400,
    setupHtml({
      field: 'code',
      message:
        'That setup code doesn&#39;t match. Use the code in the server log or in .openstudio/setup-code.',
    }),
  );
});

test('setup retained names email and workspace escape HTML attributes', async () => {
  const f = await pages({ setup: false });
  await expectPage(
    await f.post('/setup', {
      ...values,
      code: '',
      name: '<script>"&',
      email: 'a"<b@example.org',
      workspace: '<News>&',
    }),
    400,
    setupHtml({
      field: 'code',
      message:
        'That setup code doesn&#39;t match. Use the code in the server log or in .openstudio/setup-code.',
      values: {
        name: '&lt;script&gt;&quot;&amp;',
        email: 'a&quot;&lt;b@example.org',
        workspace: '&lt;News&gt;&amp;',
      },
    }),
  );
});
