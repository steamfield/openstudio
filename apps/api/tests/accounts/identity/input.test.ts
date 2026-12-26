/** Covers exact form refusals and normalization at the public validators. */
import { expect, test } from 'bun:test';
import {
  AccountInputError,
  checkEmail,
  checkName,
  checkPassword,
} from '../../../src/accounts/input';

for (const value of ['', '   ']) {
  test(`empty name ${JSON.stringify(value)} needs a name`, () => {
    expect(() => checkName(value)).toThrow(new AccountInputError('name', 'Enter a name.'));
    try {
      checkName(value);
    } catch (error) {
      expect(error).toMatchObject({ field: 'name', message: 'Enter a name.' });
    }
  });
}
test('long names get the exact name refusal', () => {
  try {
    checkName('n'.repeat(101));
    throw new Error('accepted');
  } catch (error) {
    expect(error).toBeInstanceOf(AccountInputError);
    expect(error).toMatchObject({
      field: 'name',
      message: 'Use a name of 100 characters or fewer.',
    });
  }
});
for (const value of [
  '',
  ' ',
  'dana',
  'a@@b.org',
  'a@b',
  'a b@c.org',
  'a@.org',
  'r&d@example.org',
  'dana@exa_mple.org',
  `${'a'.repeat(249)}@b.org`,
]) {
  test(`invalid email ${JSON.stringify(value)} gets the email refusal`, () => {
    try {
      checkEmail(value);
      throw new Error('accepted');
    } catch (error) {
      expect(error).toBeInstanceOf(AccountInputError);
      expect(error).toMatchObject({
        field: 'email',
        message: 'Enter an email address like dana@example.org.',
      });
    }
  });
}
for (const value of ['', ' ', 'a'.repeat(11)]) {
  test(`short password ${JSON.stringify(value)} gets the minimum refusal`, () => {
    try {
      checkPassword(value);
      throw new Error('accepted');
    } catch (error) {
      expect(error).toBeInstanceOf(AccountInputError);
      expect(error).toMatchObject({
        field: 'password',
        message: 'Use a password of at least 12 characters.',
      });
    }
  });
}
test('long passwords get the exact maximum refusal', () => {
  try {
    checkPassword('p'.repeat(257));
    throw new Error('accepted');
  } catch (error) {
    expect(error).toBeInstanceOf(AccountInputError);
    expect(error).toMatchObject({
      field: 'password',
      message: 'Use a password of 256 characters or fewer.',
    });
  }
});
test('accepted inputs normalize names and emails and preserve password spaces', () => {
  expect([
    checkName('  Dana  '),
    checkEmail(' DANA@Example.ORG '),
    checkPassword('  1234567890  '),
  ]).toEqual(['Dana', 'dana@example.org', '  1234567890  ']);
  expect([
    checkName('n'.repeat(100)),
    checkEmail(`${'a'.repeat(248)}@b.org`),
    checkPassword('p'.repeat(256)),
  ]).toEqual(['n'.repeat(100), `${'a'.repeat(248)}@b.org`, 'p'.repeat(256)]);
});

test('wrong input types receive typed form refusals and spaces remain a valid password', () => {
  const cases: [(value: string) => string, string, string][] = [
    [checkName, 'name', 'Enter a name.'],
    [checkEmail, 'email', 'Enter an email address like dana@example.org.'],
    [checkPassword, 'password', 'Use a password of at least 12 characters.'],
  ];
  for (const [check, field, message] of cases) {
    for (const value of [undefined, null, 42, {}, []]) {
      try {
        Reflect.apply(check, undefined, [value]);
        throw new Error('accepted');
      } catch (error) {
        expect(error).toBeInstanceOf(AccountInputError);
        expect(error).toMatchObject({ field, message });
      }
    }
  }
  expect(checkPassword(' '.repeat(12))).toBe(' '.repeat(12));
});
