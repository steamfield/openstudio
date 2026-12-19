/** Accounts startup output gives setup or member instructions without the signing secret. */
import { expect, test } from 'bun:test';
import { startLines } from '../../../src/cli/banner';

const base = {
  version: '1.2.3',
  folder: '/srv/charts',
  charts: 2,
  port: 6170,
  token: 'a-signing-secret-must-never-appear',
  site: {
    origin: 'https://studio.example.org',
    host: 'studio.example.org',
    secure: true,
    trustProxy: false,
  },
};

test('accounts needing setup print the grouped code and HTTPS instructions', () => {
  expect(
    startLines({
      ...base,
      accounts: { setupCode: '0123456789abcdef0123456789abcdef', members: 0, admins: 0 },
    }),
  ).toEqual([
    'OpenStudio 1.2.3, accounts mode',
    'Charts   /srv/charts/charts (2 charts)',
    'Editor   https://studio.example.org/',
    'Set up   https://studio.example.org/setup with code 01234567-89abcdef-01234567-89abcdef',
    'The code is also in .openstudio/setup-code.',
    'MCP      https://studio.example.org/mcp',
    'Each member creates an agent token from the account menu.',
    'Logs     /srv/charts/.openstudio/logs',
    "The sign-in cookie needs HTTPS. Put a TLS proxy in front, such as the compose file's proxy profile, and set OPENSTUDIO_TRUST_PROXY=1.",
    'Press Ctrl+C to stop.',
  ]);
});

test.each([false, true])(
  'set-up accounts in Docker print members and MCP with proxy trust %s',
  (trustProxy) => {
    expect(
      startLines({
        ...base,
        charts: 1,
        docker: true,
        folderLabel: '/data',
        site: {
          origin: 'http://localhost:6170',
          host: 'localhost:6170',
          secure: false,
          trustProxy,
        },
        accounts: { setupCode: null, members: 3, admins: 2 },
      }),
    ).toEqual([
      'OpenStudio 1.2.3, accounts mode',
      'Charts   /data/charts (1 chart)',
      'Editor   http://localhost:6170/',
      'Members  3 (2 admins)',
      'MCP      http://localhost:6170/mcp',
      'Each member creates an agent token from the account menu.',
      'Logs     /data/.openstudio/logs',
      'Press Ctrl+C to stop.',
    ]);
  },
);

test('accounts behind a trusted HTTPS proxy need no HTTPS reminder', () => {
  expect(
    startLines({
      ...base,
      site: { ...base.site, trustProxy: true },
      accounts: { setupCode: null, members: 1, admins: 1 },
    }),
  ).toEqual([
    'OpenStudio 1.2.3, accounts mode',
    'Charts   /srv/charts/charts (2 charts)',
    'Editor   https://studio.example.org/',
    'Members  1 (1 admins)',
    'MCP      https://studio.example.org/mcp',
    'Each member creates an agent token from the account menu.',
    'Logs     /srv/charts/.openstudio/logs',
    'Press Ctrl+C to stop.',
  ]);
});
