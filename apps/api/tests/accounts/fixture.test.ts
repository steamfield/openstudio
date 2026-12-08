/** The accounts fixture and the refusal mapping every phase 2 lane relies on. */
import { afterEach, expect, test } from 'bun:test';
import { AgentTokenNameError } from '../../src/accounts/agent-tokens';
import { accountFailure } from '../../src/accounts/http-errors';
import { AccountInputError } from '../../src/accounts/input';
import { LinkUnusableError } from '../../src/accounts/links';
import { SetupCodeError, SetupDoneError } from '../../src/accounts/setup';
import { EmailTakenError, LastAdminError, MemberNotFoundError } from '../../src/accounts/users';
import { envelope } from '../../src/errors';
import { accountsDeps, addMember, setUp, signIn } from '../helpers/accounts';

const open: { db: { close(): void } }[] = [];
afterEach(() => {
  for (const deps of open.splice(0)) deps.db.close();
});

test('the fixture sets up a server and signs two members into separate sessions', async () => {
  const deps = accountsDeps();
  open.push(deps);
  const ada = await setUp(deps);
  await addMember(deps, { name: 'Bo', email: 'bo@example.org' });
  const [first, second] = [
    await signIn(deps, 'ada@example.org'),
    await signIn(deps, 'bo@example.org'),
  ];
  expect({ ada: first.member, bo: second.member.role }).toEqual({ ada, bo: 'member' });
  expect(first.cookie).toStartWith('__Host-openstudio_session=');
  expect(first.csrf).not.toBe(second.csrf);
  expect(deps.setupFile.contents).toBeNull();
});

test('each accounts refusal maps to its envelope with its own sentence', () => {
  const cases = [
    new AccountInputError('email', 'Enter an email address, such as dana@example.org.'),
    new AgentTokenNameError(),
    new SetupCodeError(),
    new MemberNotFoundError('m9'),
    new LastAdminError(),
    new EmailTakenError(),
    new SetupDoneError(),
    new LinkUnusableError('reset'),
  ];
  const mapped = cases.map((error) => {
    const failure = accountFailure(error);
    if (!failure) throw new Error(`${error.name} was not mapped`);
    return [failure.status, envelope(failure, 'r').error];
  });
  expect(mapped).toEqual([
    [
      400,
      {
        code: 'invalid_input',
        message: cases[0].message,
        requestId: 'r',
        issues: [{ path: 'email', message: cases[0].message }],
      },
    ],
    [
      400,
      {
        code: 'invalid_input',
        message: cases[1].message,
        requestId: 'r',
        issues: [{ path: 'name', message: cases[1].message }],
      },
    ],
    [
      400,
      {
        code: 'invalid_input',
        message: cases[2].message,
        requestId: 'r',
        issues: [{ path: 'code', message: cases[2].message }],
      },
    ],
    [404, { code: 'not_found', message: cases[3].message, requestId: 'r' }],
    [409, { code: 'last_admin', message: cases[4].message, requestId: 'r' }],
    [409, { code: 'email_taken', message: cases[5].message, requestId: 'r' }],
    [409, { code: 'setup_done', message: cases[6].message, requestId: 'r' }],
    [410, { code: 'link_unusable', message: cases[7].message, requestId: 'r' }],
  ]);
  expect(accountFailure(new Error('other'))).toBeNull();
});
