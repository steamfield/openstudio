/** Signed-in helper sessions for the accounts server commands: sign-in and sign-out through the proxy, member sessions, requests and MCP calls. */
import type { ServerTag } from '@openstudio/library/location';
import type { BrowserCommand } from 'vitest/node';
import type { AccountSession, LocalServer } from './local-server-process';
import { agentTokens, memberSessions, routes, serverFor, sessions } from './local-server-registry';

export function cookiePrefix(server: LocalServer) {
  return `os_${server.token}_`;
}

/** Signs in through the Vite proxy so its Set-Cookie translation reaches the shared browser jar.
 * @throws HTTP or parse errors when sign-in or the authenticated page is refused.
 */
export async function accountsSignIn(
  { context, project }: Parameters<BrowserCommand>[0],
  key: string,
  email: string,
) {
  const server = serverFor(key);
  const credentials = server.accountMembers.get(email);
  if (!credentials) throw new Error(`No fixture member has email ${email}.`);
  const origin = project.vite.resolvedUrls?.local[0];
  if (!origin) throw new Error('Vitest has no accounts proxy origin.');
  const response = await context.request.post(new URL('/sign-in', origin).href, {
    headers: { 'X-OpenStudio-Token': key },
    form: credentials,
    maxRedirects: 0,
  });
  if (response.status() !== (server.demo ? 200 : 303))
    throw new Error(`Sign-in returned ${response.status()}: ${await response.text()}`);
  const cookie = response
    .headersArray()
    .filter(({ name }) => name.toLowerCase() === 'set-cookie')
    .map(({ value }) => value.split(';')[0]?.replace(cookiePrefix(server), ''))
    .join('; ');
  const page = await context.request.get(new URL('/_studio/__served-page', origin).href, {
    headers: { 'X-OpenStudio-Token': key },
    maxRedirects: 0,
  });
  const content = (await page.text()).match(
    /<meta name="openstudio-server" content="([^"]*)">/,
  )?.[1];
  const tag: ServerTag | null = content ? JSON.parse(content.replace(/&quot;/g, '"')) : null;
  if (!page.ok() || tag?.mode !== 'accounts')
    throw new Error('The proxied page has no accounts tag.');
  routes.set(tag.token, server);
  const members = sessions.get(key) ?? new Map<string, AccountSession[]>();
  members.set(email, [...(members.get(email) ?? []), { cookie, csrf: tag.token }]);
  sessions.set(key, members);
  return tag;
}

/** Ends every session this browser harness opened for the member without changing membership.
 * @throws HTTP or network errors when a real sign-out request fails.
 */
export async function accountsSignOut(key: string, email: string) {
  const server = serverFor(key);
  if (!server.accountMembers.has(email)) throw new Error(`No fixture member has email ${email}.`);
  for (const session of sessions.get(key)?.get(email) ?? []) {
    const response = await fetch(`${server.origin}/sign-out`, {
      method: 'POST',
      headers: { origin: server.publicOrigin, cookie: session.cookie },
      redirect: 'manual',
    });
    if (response.status !== 303) throw new Error(`Sign-out returned ${response.status}.`);
  }
  sessions.get(key)?.delete(email);
  memberSessions.get(key)?.delete(email);
}

/** Finds Ada's active helper session for direct server requests.
 * @throws Error when Ada has not signed in.
 */
export function adminSession(key: string): AccountSession {
  const server = serverFor(key);
  const email = server.accounts?.admin.email;
  const session = email && sessions.get(key)?.get(email)?.at(-1);
  if (!session) throw new Error('Sign Ada in before accessing accounts themes.');
  return session;
}

/** Opens an independent session without changing the browser's cookie jar.
 * @throws Authentication errors, including the email of an unknown fixture member.
 */
export function memberSession(key: string, email: string): Promise<AccountSession> {
  const members = memberSessions.get(key) ?? new Map<string, Promise<AccountSession>>();
  memberSessions.set(key, members);
  let pending = members.get(email);
  if (!pending) {
    pending = serverFor(key)
      .signIn(email)
      .then((session) => {
        const known = sessions.get(key) ?? new Map<string, AccountSession[]>();
        known.set(email, [...(known.get(email) ?? []), session]);
        sessions.set(key, known);
        return session;
      });
    members.set(email, pending);
  }
  return pending;
}

/** Sends a member's API request with their real session and CSRF value.
 * @throws Authentication, network or JSON parse errors.
 */
export async function accountsRequest(
  key: string,
  email: string,
  path: string,
  init: RequestInit = {},
) {
  const server = serverFor(key);
  const session = await memberSession(key, email);
  const headers = new Headers(init.headers);
  headers.set('cookie', session.cookie);
  headers.set('origin', server.publicOrigin);
  headers.set('X-OpenStudio-Token', session.csrf);
  const response = await fetch(`${server.origin}/_studio/v1${path}`, { ...init, headers });
  const text = await response.text();
  const body: unknown = !text
    ? null
    : response.headers.get('content-type')?.includes('application/json')
      ? JSON.parse(text)
      : text;
  return { status: response.status, body };
}

/** Creates one agent token per server and member, including concurrent calls.
 * @throws HTTP or parse errors when token creation is refused.
 */
export function agentToken(key: string, email: string): Promise<string> {
  const members = agentTokens.get(key) ?? new Map<string, Promise<string>>();
  agentTokens.set(key, members);
  let pending = members.get(email);
  if (!pending) {
    pending = accountsRequest(key, email, '/me/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Browser test agent', expiresAt: null }),
    }).then(({ status, body }) => {
      if (
        status !== 201 ||
        !body ||
        typeof body !== 'object' ||
        !('token' in body) ||
        typeof body.token !== 'string'
      )
        throw new Error(
          `Agent token for ${email} returned HTTP ${status}: ${JSON.stringify(body)}`,
        );
      return body.token;
    });
    members.set(email, pending);
  }
  return pending;
}

/** Calls MCP with the same client metadata in local and accounts mode.
 * @throws HTTP, network or parse errors when MCP cannot answer.
 */
export async function callMcp(
  server: LocalServer,
  name: string,
  args: Record<string, unknown>,
  token?: string,
) {
  const response = await fetch(`${server.origin}/mcp`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'Mcp-Protocol-Version': '2026-07-28',
      'Mcp-Method': 'tools/call',
      'Mcp-Name': name,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name,
        arguments: args,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientCapabilities': {},
          'io.modelcontextprotocol/clientInfo': {
            name: 'claude-code',
            title: 'Claude Code',
            version: '1',
          },
        },
      },
    }),
  });
  if (!response.ok)
    throw new Error(`MCP returned HTTP ${response.status}: ${await response.text()}`);
  return response.json();
}
