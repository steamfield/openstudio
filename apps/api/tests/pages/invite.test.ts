/** Invite pages preserve links on reads and failed writes, and grant only the invited identity. */
import { expect, test } from 'bun:test';
import { createInvite, INVITE_MS, readLink } from '../../src/accounts/links';
import { listMembers, renameMember } from '../../src/accounts/users';
import { PASSWORD } from '../helpers/accounts';
import { expectPage, expectSignedIn, inviteHtml, pages, unusableHtml } from './fixtures';

/** Issues an invite using the real link service and the fixture's admin. */
async function invitation(options: { email?: string; role?: 'admin' | 'member' } = {}) {
  const f = await pages();
  if (!f.admin) throw new Error('The invite fixture needs an admin.');
  const issued = createInvite(
    f.deps.db,
    {
      email: options.email ?? 'dana@example.org',
      role: options.role ?? 'member',
      createdBy: f.admin.id,
    },
    f.deps.clock,
  );
  return { ...f, ...issued, path: `/invite/${issued.code}` };
}

test('two invite GETs leave the link usable and a short password consumes nothing', async () => {
  const f = await invitation();
  await expectPage(await f.get(f.path), 200, inviteHtml(f.code));
  await expectPage(await f.get(f.path), 200, inviteHtml(f.code));
  expect(readLink(f.deps.db, 'invite', f.code, f.deps.clock.now())).toEqual(f.link);
  await expectPage(
    await f.post(f.path, { name: 'Dana', password: 'short' }),
    400,
    inviteHtml(
      f.code,
      {},
      {
        values: { name: 'Dana' },
        field: 'password',
        message: 'Use a password of at least 12 characters.',
      },
    ),
  );
  expect(readLink(f.deps.db, 'invite', f.code, f.deps.clock.now())).toEqual(f.link);
  await expectSignedIn(f, await f.post(f.path, { name: 'Dana', password: PASSWORD }), '/', {
    name: 'Dana',
    email: 'dana@example.org',
    role: 'member',
  });
  await expectPage(await f.get(f.path), 410, unusableHtml('invite'));
  await expectPage(
    await f.post(f.path, { name: 'Again', password: PASSWORD }),
    410,
    unusableHtml('invite'),
  );
});

test('invite success grants the link email and admin role despite submitted alternatives', async () => {
  const f = await invitation({ role: 'admin' });
  await expectPage(await f.get(f.path), 200, inviteHtml(f.code, { role: 'admin' }));
  await expectSignedIn(
    f,
    await f.post(f.path, {
      name: 'Dana',
      password: PASSWORD,
      email: 'evil@example.org',
      role: 'member',
      next: '#/ignored',
    }),
    '/',
    { name: 'Dana', email: 'dana@example.org', role: 'admin' },
  );
});

test('expired invite GET and POST show the unusable page', async () => {
  const f = await invitation();
  f.tick(INVITE_MS);
  await expectPage(await f.get(f.path), 410, unusableHtml('invite'));
  await expectPage(
    await f.post(f.path, { name: 'Dana', password: PASSWORD }),
    410,
    unusableHtml('invite'),
  );
});

test('duplicate email releases the consumed invite and shows the exact refusal', async () => {
  const f = await invitation({ email: 'ada@example.org' });
  await expectPage(
    await f.post(f.path, { name: 'Dana', password: PASSWORD }),
    400,
    inviteHtml(
      f.code,
      { email: 'ada@example.org' },
      { values: { name: 'Dana' }, message: 'Someone on this server already uses that email.' },
    ),
  );
  expect(readLink(f.deps.db, 'invite', f.code, f.deps.clock.now())).toEqual(f.link);
  await expectPage(await f.get(f.path), 200, inviteHtml(f.code, { email: 'ada@example.org' }));
});

test('invite names and fixed email are escaped in text and attributes', async () => {
  const f = await invitation({ email: 'dana<&"@example.org' });
  if (!f.admin) throw new Error('The invite fixture needs an admin.');
  renameMember(f.deps.db, f.admin.id, '<script>alert("x")</script>', f.deps.clock.now);
  f.deps.db.prepare('UPDATE setting SET value = ? WHERE key = ?').run('<Metro>&', 'workspace.name');
  await expectPage(
    await f.post(f.path, { name: '<script>"&', password: 'short' }),
    400,
    inviteHtml(
      f.code,
      {
        email: 'dana&lt;&amp;&quot;@example.org',
        inviter: '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
      },
      {
        workspace: '&lt;Metro&gt;&amp;',
        values: { name: '&lt;script&gt;&quot;&amp;' },
        field: 'password',
        message: 'Use a password of at least 12 characters.',
      },
    ),
  );
});

test('a missing invite name is refused before consumption', async () => {
  const f = await invitation();
  await expectPage(
    await f.post(f.path, { password: PASSWORD }),
    400,
    inviteHtml(f.code, {}, { field: 'name', message: 'Enter a name.' }),
  );
  expect(readLink(f.deps.db, 'invite', f.code, f.deps.clock.now())).toEqual(f.link);
});

test('an unexpected invite write failure releases the link and reaches the error handler', async () => {
  const f = await invitation();
  f.deps.db.run(
    `CREATE TRIGGER refuse_member BEFORE INSERT ON "user" BEGIN SELECT RAISE(ABORT, 'private storage failure'); END`,
  );
  const errors: Error[] = [];
  f.app.onError((error, c) => {
    errors.push(error);
    return c.text('Could not complete the request.', 500);
  });
  const response = await f.post(f.path, { name: 'Dana', password: PASSWORD });
  expect([response.status, await response.text()]).toEqual([
    500,
    'Could not complete the request.',
  ]);
  expect(errors.map((error) => error.message)).toEqual(['private storage failure']);
  expect(readLink(f.deps.db, 'invite', f.code, f.deps.clock.now())).toEqual(f.link);
  f.deps.db.run('DROP TRIGGER refuse_member');
  await expectSignedIn(f, await f.post(f.path, { name: 'Dana', password: PASSWORD }), '/', {
    name: 'Dana',
    email: 'dana@example.org',
    role: 'member',
  });
});

test('concurrent posts of one invite accept exactly one member and consume the code', async () => {
  const f = await invitation();
  const responses = await Promise.all([
    f.post(f.path, { name: 'Dana', password: PASSWORD }),
    f.post(f.path, { name: 'Dana', password: PASSWORD }),
  ]);
  expect(responses.map((response) => response.status).sort((a, b) => a - b)).toEqual([303, 410]);
  for (const response of responses) {
    if (response.status === 303) {
      await expectSignedIn(f, response, '/', {
        name: 'Dana',
        email: 'dana@example.org',
        role: 'member',
      });
    } else {
      await expectPage(response, 410, unusableHtml('invite'));
    }
  }
  expect(listMembers(f.deps.db).filter((member) => member.email === 'dana@example.org')).toEqual([
    {
      id: expect.any(String),
      name: 'Dana',
      email: 'dana@example.org',
      role: 'member',
      createdAt: expect.any(Number),
      lastActiveAt: expect.any(Number),
    },
  ]);
  expect(readLink(f.deps.db, 'invite', f.code, f.deps.clock.now())).toBeNull();
});
