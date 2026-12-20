/** SMTP settings must be safe before the server starts or migrates an account database. */
import { expect, test } from 'bun:test';
import { parseLocalArgs, UsageError } from '../../../src/cli/args';

const env = {
  OPENSTUDIO_ACCOUNTS: '1',
  OPENSTUDIO_SECRET: 'accounts-secret-with-32-characters',
  OPENSTUDIO_PUBLIC_URL: 'https://studio.example.org',
  OPENSTUDIO_SMTP_HOST: 'smtp.example.org',
  OPENSTUDIO_SMTP_FROM: 'desk@example.org',
};

test('SMTP defaults to submission with STARTTLS and accepts an explicit TLS port and credentials', () => {
  const accounts = (settings: Record<string, string>) =>
    parseLocalArgs(['local'], { ...env, ...settings }).accounts;
  const base = { host: 'smtp.example.org', from: 'desk@example.org' };
  expect(accounts({})).toEqual({ secret: env.OPENSTUDIO_SECRET, smtp: { ...base, port: 587 } });
  expect(
    accounts({
      OPENSTUDIO_SMTP_PORT: '465',
      OPENSTUDIO_SMTP_USER: 'desk',
      OPENSTUDIO_SMTP_PASSWORD: 'test',
    }),
  ).toEqual({
    secret: env.OPENSTUDIO_SECRET,
    smtp: { ...base, port: 465, auth: { user: 'desk', pass: 'test' } },
  });
});

test.each([
  ['HOST', ''],
  ['HOST', 'https://smtp.example.org'],
  ['FROM', ''],
  ['FROM', 'a@b.org,c@d.org'],
  ['FROM', 'desk@example.org\r\nBcc: other@example.org'],
  ['PORT', '0'],
  ['PORT', '65536'],
  ['PORT', '25.5'],
  ['USER', 'desk'],
  ['PASSWORD', 'a-secret'],
])('refuses incomplete SMTP %s (%s) before startup', (field, value) => {
  const parse = () => parseLocalArgs(['local'], { ...env, [`OPENSTUDIO_SMTP_${field}`]: value });
  expect(parse).toThrow(UsageError);
  expect(parse).toThrow(/OPENSTUDIO_SMTP_/);
});
