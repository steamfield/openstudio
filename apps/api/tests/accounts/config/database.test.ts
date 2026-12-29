/** Checks the process database's WAL and member-access cleanup after HTTP removal. */
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readServerTag } from '@openstudio/library/location';
import { MIGRATIONS } from '../../../src/db/migrations';
import { PASSWORD } from '../../helpers/accounts';
import { processHarness } from '../../helpers/process';

const harness = processHarness();
afterEach(() => harness.cleanup());

/** Reads the browser credentials returned by an account form.
 * @throws Fetch or parsing failures when the editor cannot supply a session tag.
 */
async function browser(origin: string, response: Response) {
  expect([response.status, response.headers.get('location')]).toEqual([303, '/']);
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const html = await (await fetch(`${origin}/`, { headers: { cookie } })).text();
  const content = /<meta name="openstudio-server" content="([^"]+)">/.exec(html)?.[1];
  const tag = readServerTag(content?.replaceAll('&quot;', '"').replaceAll('&amp;', '&') ?? null);
  if (!tag) throw new Error(`Missing account tag: ${html}`);
  return { cookie, 'x-openstudio-token': tag.token, origin, 'content-type': 'application/json' };
}

test('the process migrates with WAL and removes member credentials and agent tokens', async () => {
  const folder = await harness.temp();
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  const running = await harness.startLocal(
    (port) => [
      process.execPath,
      'src/main.ts',
      'local',
      folder,
      '--port',
      String(port),
      '--public-url',
      `http://127.0.0.1:${port}`,
      '--no-open',
    ],
    resolve(import.meta.dirname, '../../..'),
    {
      ...process.env,
      OPENSTUDIO_ASSETS: assets,
      OPENSTUDIO_ACCOUNTS: '1',
      OPENSTUDIO_SECRET: 'database-process-secret-with-32-characters',
      OPENSTUDIO_TOKEN: '',
      OPENSTUDIO_PUBLIC_URL: '',
      OPENSTUDIO_TRUST_PROXY: '0',
      OPENSTUDIO_DOCKER: '0',
    },
  );
  const origin = `http://127.0.0.1:${running.port}`;
  const code = await readFile(join(folder, '.openstudio/setup-code'), 'utf8');
  const admin = await browser(
    origin,
    await fetch(`${origin}/setup`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin },
      body: new URLSearchParams({
        code,
        name: 'Ada',
        email: 'ada@example.org',
        password: PASSWORD,
        workspace: 'Metro Desk',
      }),
    }),
  );
  const inviteResponse = await fetch(`${origin}/_studio/v1/admin/invites`, {
    method: 'POST',
    headers: admin,
    body: JSON.stringify({ email: 'bea@example.org', role: 'member' }),
  });
  expect(inviteResponse.status).toBe(201);
  const invite = await inviteResponse.json();
  const member = await browser(
    origin,
    await fetch(invite.url, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin },
      body: new URLSearchParams({ name: 'Bea', password: PASSWORD }),
    }),
  );
  const profileResponse = await fetch(`${origin}/_studio/v1/me`, { headers: member });
  const profile = await profileResponse.json();
  expect([profileResponse.status, profile]).toEqual([
    200,
    {
      id: expect.any(String),
      name: 'Bea',
      email: 'bea@example.org',
      role: 'member',
      workspace: 'Metro Desk',
      passwords: true,
      hasPassword: true,
    },
  ]);
  const tokenResponse = await fetch(`${origin}/_studio/v1/me/tokens`, {
    method: 'POST',
    headers: member,
    body: JSON.stringify({ name: 'Agent', expiresAt: null }),
  });
  const token = await tokenResponse.json();
  expect([tokenResponse.status, token]).toEqual([
    201,
    {
      token: expect.any(String),
      info: {
        id: expect.any(String),
        name: 'Agent',
        createdAt: expect.any(Number),
        lastUsedAt: null,
        expiresAt: null,
      },
    },
  ]);
  const removed = await fetch(`${origin}/_studio/v1/admin/members/${profile.id}`, {
    method: 'DELETE',
    headers: admin,
  });
  expect([removed.status, await removed.text()]).toEqual([204, '']);
  const denied = await fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: {
      'x-request-id': 'removed-agent',
      authorization: `Bearer ${token.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  expect([denied.status, await denied.json()]).toEqual([
    401,
    {
      error: {
        code: 'signed_out',
        message:
          'Check the bearer token in your MCP client. You can create a new one under Agent tokens in OpenStudio.',
        requestId: 'removed-agent',
      },
    },
  ]);
  running.child.kill('SIGTERM');
  expect(await running.exited).toBe(0);
  const db = new Database(join(folder, '.openstudio/server.db'), { readonly: true });
  try {
    expect({
      journal: db.query('PRAGMA journal_mode').get(),
      version: db.query('PRAGMA user_version').get(),
      members: db.query('SELECT id FROM "user" WHERE id = ?').all(profile.id),
      tokens: db.query('SELECT id FROM agent_token WHERE userId = ?').all(profile.id),
      accounts: db.query('SELECT id FROM account WHERE userId = ?').all(profile.id),
      sessions: db.query('SELECT id FROM session WHERE userId = ?').all(profile.id),
    }).toEqual({
      journal: { journal_mode: 'wal' },
      version: { user_version: MIGRATIONS.length },
      members: [],
      tokens: [],
      accounts: [],
      sessions: [],
    });
  } finally {
    db.close();
  }
});
