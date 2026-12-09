/** Pins account refusals through the assembled app and real signed-in cookies. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../src/app';
import { ErrorEnvelope } from '../../src/errors';
import { createLogger } from '../../src/logging';
import { accountsDeps, type Browser, setUp, signIn } from '../helpers/accounts';

const deps = accountsDeps();
const app = createApp({
  mode: 'accounts',
  accounts: deps,
  site: deps.site,
  token: '',
  folder: '/charts',
  version: 'test',
  store: createMemoryStore(),
  assets: { embedded: new Map() },
  logger: createLogger('silent'),
});
let browser: Browser;
beforeAll(async () => {
  await setUp(deps);
  browser = await signIn(deps, 'ada@example.org');
});
afterAll(() => deps.db.close());

/** One refused request and its complete public failure. */
interface RefusalCase {
  name: string;
  method: string;
  path: string;
  body?: unknown;
  cookie: boolean;
  csrf: boolean;
  status: number;
  error: {
    code: 'last_admin' | 'invalid_input' | 'signed_out' | 'csrf';
    message: string;
    issues?: { path: string; message: string }[];
  };
}
const refusals: RefusalCase[] = [
  {
    name: 'only admin demotion',
    method: 'PUT',
    path: '/admin/members/self/role',
    body: { role: 'member' },
    cookie: true,
    csrf: true,
    status: 409,
    error: {
      code: 'last_admin',
      message: 'Make another member an admin first. A server needs at least one admin.',
    },
  },
  {
    name: 'bad invite email',
    method: 'POST',
    path: '/admin/invites',
    body: { email: 'bad', role: 'member' },
    cookie: true,
    csrf: true,
    status: 400,
    error: {
      code: 'invalid_input',
      message: 'Enter an email address like dana@example.org.',
      issues: [{ path: 'email', message: 'Enter an email address like dana@example.org.' }],
    },
  },
  {
    name: 'profile without a cookie',
    method: 'GET',
    path: '/me',
    cookie: false,
    csrf: false,
    status: 401,
    error: { code: 'signed_out', message: 'Signed out. Sign in again to save.' },
  },
  {
    name: 'token creation without CSRF',
    method: 'POST',
    path: '/me/tokens',
    body: { name: 'Agent', expiresAt: null },
    cookie: true,
    csrf: false,
    status: 403,
    error: { code: 'csrf', message: 'This page is out of date. Reload it and try again.' },
  },
];

test.each(refusals)('$name returns its complete envelope', async ({
  method,
  path,
  body,
  cookie,
  csrf,
  status,
  error,
}) => {
  const response = await app.request(
    `${deps.site.origin}/_studio/v1${path.replace('self', browser.member.id)}`,
    {
      method,
      headers: {
        host: deps.site.host,
        origin: deps.site.origin,
        'x-request-id': 'account-wiring',
        ...(cookie ? { cookie: browser.cookie } : {}),
        ...(csrf ? { 'x-openstudio-token': browser.csrf } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    status,
    { error: { ...error, requestId: 'account-wiring' } },
  ]);
});
