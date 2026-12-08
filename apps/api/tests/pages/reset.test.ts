/** Reset pages validate before consumption and recover failed password writes. */
import { expect, test } from 'bun:test';
import { createReset, RESET_MS, readLink } from '../../src/accounts/links';
import { PASSWORD } from '../helpers/accounts';
import { expectPage, expectSignedIn, pages, resetHtml, unusableHtml } from './fixtures';

const NEW_PASSWORD = 'a replacement password';

/** Issues a reset link for the fixture's admin using the real link service. */
async function reset() {
  const f = await pages();
  if (!f.admin) throw new Error('The reset fixture needs an admin.');
  const issued = createReset(
    f.deps.db,
    { userId: f.admin.id, createdBy: f.admin.id },
    f.deps.clock,
  );
  f.deps.sessions.accessChanged(f.admin.id);
  return { ...f, ...issued, path: `/reset/${issued.code}` };
}

test('reset GET does not consume; POST replaces the password, signs in, and cannot be reused', async () => {
  const f = await reset();
  await expectPage(await f.get(f.path), 200, resetHtml(f.code));
  expect(readLink(f.deps.db, 'reset', f.code, f.deps.clock.now())).toEqual(f.link);
  await expectSignedIn(
    f,
    await f.post(f.path, { password: NEW_PASSWORD, email: 'evil@example.org', next: '#/ignored' }),
    '/',
    { name: 'Ada', email: 'ada@example.org', role: 'admin' },
  );
  expect(await f.deps.sessions.signIn({ email: 'ada@example.org', password: PASSWORD })).toEqual({
    kind: 'mismatch',
  });
  await expectSignedIn(
    f,
    await f.post('/sign-in', { email: 'ada@example.org', password: NEW_PASSWORD }),
    '/',
    { name: 'Ada', email: 'ada@example.org', role: 'admin' },
  );
  await expectPage(await f.get(f.path), 410, unusableHtml('reset'));
  await expectPage(
    await f.post(f.path, { password: 'another replacement' }),
    410,
    unusableHtml('reset'),
  );
});

test('missing reset password re-renders beside the field without consuming', async () => {
  const f = await reset();
  await expectPage(
    await f.post(f.path),
    400,
    resetHtml(f.code, { field: 'password', message: 'Use a password of at least 12 characters.' }),
  );
  expect(readLink(f.deps.db, 'reset', f.code, f.deps.clock.now())).toEqual(f.link);
});

test('expired reset GET and POST show the reset lifetime', async () => {
  const f = await reset();
  f.tick(RESET_MS);
  await expectPage(await f.get(f.path), 410, unusableHtml('reset'));
  await expectPage(await f.post(f.path, { password: NEW_PASSWORD }), 410, unusableHtml('reset'));
});

test('a failed reset write releases the consumed link and propagates the storage error', async () => {
  const f = await reset();
  f.deps.db.run(
    `CREATE TRIGGER refuse_password BEFORE UPDATE OF password ON account BEGIN SELECT RAISE(ABORT, 'private password storage failure'); END`,
  );
  const errors: Error[] = [];
  f.app.onError((error, c) => {
    errors.push(error);
    return c.text('Could not complete the request.', 500);
  });
  const failed = await f.post(f.path, { password: NEW_PASSWORD });
  expect([failed.status, await failed.text()]).toEqual([500, 'Could not complete the request.']);
  expect(errors.map((error) => error.message)).toEqual(['private password storage failure']);
  expect(readLink(f.deps.db, 'reset', f.code, f.deps.clock.now())).toEqual(f.link);
  f.deps.db.run('DROP TRIGGER refuse_password');
  await expectSignedIn(f, await f.post(f.path, { password: NEW_PASSWORD }), '/', {
    name: 'Ada',
    email: 'ada@example.org',
    role: 'admin',
  });
});
