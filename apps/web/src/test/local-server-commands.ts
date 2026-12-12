/** Node commands and per-server HTTP routing for real local and accounts browser fixtures. */
import { spawn } from 'node:child_process';
import { lstat, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ServerTag } from '@openstudio/library/location';
import type { ThemeMeta, ThemeRecord } from '@openstudio/library/theme-types';
import type { ChartMeta } from '@openstudio/library/types';
import type { ProxyOptions } from 'vite';
import type { BrowserCommand } from 'vitest/node';
import { type FakeProvider, type ProviderResponse, startFakeProvider } from './fake-provider';
import {
  type AccountSession,
  type AddedMember,
  addAccountMember,
  type LinkFields,
  type LocalServer,
  startLocalServer,
  useAccountLink,
} from './local-server-process';
import { setLocalWritesBlocked } from './local-write-permissions';

declare module 'vitest/browser' {
  interface BrowserCommands {
    accountsThemes(key: string): Promise<{ themes: ThemeRecord[]; defaultId: string | null }>;
    accountsPutTheme(key: string, theme: StudioTheme): Promise<ThemeMeta>;
  }
}

const providers = new Map<string, FakeProvider>();
const servers = new Map<string, LocalServer>();
const routes = new Map<string, LocalServer>();
const pageRequests = new WeakSet<object>();
const requestServers = new WeakMap<object, LocalServer>();
const sessions = new Map<string, Map<string, AccountSession[]>>();
const memberSessions = new Map<string, Map<string, Promise<AccountSession>>>();
const agentTokens = new Map<string, Map<string, Promise<string>>>();

function cookiePrefix(server: LocalServer) {
  return `os_${server.token}_`;
}

/** Signs in through the Vite proxy so its Set-Cookie translation reaches the shared browser jar.
 * @throws HTTP or parse errors when sign-in or the authenticated page is refused.
 */
async function accountsSignIn(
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
  if (response.status() !== 303)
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
async function accountsSignOut(key: string, email: string) {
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

function serverFor(token: string): LocalServer {
  const server = servers.get(token);
  if (!server) throw new Error('No local test server owns this token. Start it first.');
  return server;
}

/** Finds Ada's active helper session for direct server requests.
 * @throws Error when Ada has not signed in.
 */
function adminSession(key: string): AccountSession {
  const server = serverFor(key);
  const email = server.accounts?.admin.email;
  const session = email && sessions.get(key)?.get(email)?.at(-1);
  if (!session) throw new Error('Sign Ada in before accessing accounts themes.');
  return session;
}

async function filePath(server: LocalServer, path: string) {
  const file = resolve(server.folder, path);
  const inside = relative(server.folder, file);
  if (!inside || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside))
    throw new Error('Local test file paths must stay under their temporary folder.');
  let current = server.folder;
  for (const part of inside.split(sep)) {
    current = resolve(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink())
        throw new Error('Local test file paths cannot follow links.');
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    }
  }
  return file;
}

/** Opens an independent session without changing the browser's cookie jar.
 * @throws Authentication errors, including the email of an unknown fixture member.
 */
function memberSession(key: string, email: string): Promise<AccountSession> {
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
async function accountsRequest(key: string, email: string, path: string, init: RequestInit = {}) {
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
function agentToken(key: string, email: string): Promise<string> {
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
async function callMcp(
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

/** Commands available to browser tests; failures propagate to the calling test.
 * @throws Process, filesystem, HTTP or browser errors when a command cannot complete.
 */
export const localServerCommands = {
  accountsStart: (async (
    { project },
    options: { provider?: true; publicUrl?: 'localhost'; env?: Record<string, string> } = {},
  ) => {
    const origin = project.vite.resolvedUrls?.local[0];
    if (!origin) throw new Error('Vitest has no accounts proxy origin.');
    const fake = options.provider ? await startFakeProvider() : undefined;
    let server: LocalServer;
    try {
      server = await startLocalServer(origin, {
        accounts: true,
        publicUrl: options.publicUrl,
        ...(fake || options.env?.OPENSTUDIO_TEST_DISK_USED !== undefined
          ? { entry: 'apps/api/tests/helpers/redirected-provider-main.ts' }
          : {}),
        env: { ...(fake ? { OPENSTUDIO_TEST_PROVIDER_URL: fake.url } : {}), ...options.env },
      });
    } catch (cause) {
      await fake?.close();
      throw cause;
    }
    if (fake) providers.set(server.token, fake);
    servers.set(server.token, server);
    routes.set(server.token, server);
    return { key: server.token, accounts: server.accounts };
  }) satisfies BrowserCommand<
    [{ provider?: true; publicUrl?: 'localhost'; env?: Record<string, string> }?]
  >,
  providerQueue: (async (_, key: string, path: string, response: ProviderResponse) => {
    const fake = providers.get(key);
    if (!fake) throw new Error('Start this accounts server with provider: true.');
    fake.queue(path, response);
  }) satisfies BrowserCommand<[string, string, ProviderResponse]>,
  providerRequests: (async (_, key: string) => {
    const fake = providers.get(key);
    if (!fake) throw new Error('Start this accounts server with provider: true.');
    return fake.requests();
  }) satisfies BrowserCommand<[string]>,
  accountsSeedUsage: (async (
    _,
    key: string,
    entries: {
      email: string;
      provider: string;
      model: string;
      weeksAgo: number;
      inputTokens: number;
      outputTokens: number;
    }[],
  ) => {
    const server = serverFor(key);
    if (!server.accounts) throw new Error('Usage seeding needs an accounts server.');
    const result = await accountsRequest(key, server.accounts.admin.email, '/admin/members');
    const members = result.body;
    if (result.status !== 200 || !Array.isArray(members))
      throw new Error('Could not read members for usage seeding.');
    const rows = entries.map(({ email, ...entry }) => {
      const member = members.find((member) => member.email === email);
      if (!member) throw new Error(`No fixture member has email ${email}.`);
      return { ...entry, userId: member.id };
    });
    const child = spawn(
      'bun',
      [
        'apps/api/tests/helpers/seed-usage.ts',
        resolve(server.folder, '.openstudio/server.db'),
        JSON.stringify(rows),
      ],
      { cwd: resolve(import.meta.dirname, '../../../..'), stdio: ['ignore', 'ignore', 'pipe'] },
    );
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    await new Promise<void>((done, reject) => {
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? done() : reject(new Error(stderr))));
    });
  }) satisfies BrowserCommand<
    [
      string,
      {
        email: string;
        provider: string;
        model: string;
        weeksAgo: number;
        inputTokens: number;
        outputTokens: number;
      }[],
    ]
  >,
  accountsSignIn: accountsSignIn satisfies BrowserCommand<[string, string]>,
  accountsAddMember: (async (_, key: string, member: AddedMember) =>
    addAccountMember(serverFor(key), member)) satisfies BrowserCommand<[string, AddedMember]>,
  accountsUseLink: (async (_, key: string, url: string, fields: LinkFields) =>
    useAccountLink(serverFor(key), url, fields)) satisfies BrowserCommand<
    [string, string, LinkFields]
  >,
  accountsSignOut: (async (_, key: string, email: string) =>
    accountsSignOut(key, email)) satisfies BrowserCommand<[string, string]>,
  accountsCharts: (async (_, key: string) => {
    const server = serverFor(key);
    const email = server.accounts?.admin.email;
    const session = email && sessions.get(key)?.get(email)?.at(-1);
    if (!session) throw new Error('Sign Ada in before listing accounts charts.');
    const response = await fetch(`${server.origin}/_studio/v1/charts`, {
      headers: { cookie: session.cookie },
    });
    if (!response.ok)
      throw new Error(`Charts returned ${response.status}: ${await response.text()}`);
    const page: { charts: ChartMeta[]; misnamed: string[] } = await response.json();
    return page;
  }) satisfies BrowserCommand<[string]>,
  accountsThemes: (async (_, key: string) => {
    const server = serverFor(key);
    const session = adminSession(key);
    const responses = await Promise.all(
      ['/themes', '/theme-default'].map((path) =>
        fetch(`${server.origin}/_studio/v1${path}`, { headers: { cookie: session.cookie } }),
      ),
    );
    for (const response of responses)
      if (!response.ok)
        throw new Error(`Themes returned ${response.status}: ${await response.text()}`);
    const page: { themes: ThemeRecord[] } = await responses[0].json();
    const defaults: { id: string | null } = await responses[1].json();
    return { themes: page.themes, defaultId: defaults.id };
  }) satisfies BrowserCommand<[string]>,
  accountsPutTheme: (async (_, key: string, theme: StudioTheme) => {
    const server = serverFor(key);
    const session = adminSession(key);
    const headers = { cookie: session.cookie, 'X-OpenStudio-Token': session.csrf };
    const url = `${server.origin}/_studio/v1/themes/${encodeURIComponent(theme.id)}`;
    const previous = await fetch(url, { headers });
    if (!previous.ok && previous.status !== 404)
      throw new Error(`Theme returned ${previous.status}: ${await previous.text()}`);
    const record: ThemeRecord | null = previous.ok ? await previous.json() : null;
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        ...headers,
        origin: server.publicOrigin,
        'Content-Type': 'application/json',
        ...(record ? { 'If-Match': `"${record.meta.revision}"` } : { 'If-None-Match': '*' }),
      },
      body: JSON.stringify({ body: JSON.stringify(theme), updatedAt: Date.now() }),
    });
    if (!response.ok)
      throw new Error(`Theme write returned ${response.status}: ${await response.text()}`);
    const meta: ThemeMeta = await response.json();
    return meta;
  }) satisfies BrowserCommand<[string, StudioTheme]>,
  accountsRequest: (async (_, key: string, email: string, path: string, init: RequestInit) =>
    accountsRequest(key, email, path, init)) satisfies BrowserCommand<
    [string, string, string, RequestInit]
  >,
  accountsMcp: (async (
    _,
    key: string,
    email: string,
    name: string,
    args: Record<string, unknown>,
  ) => callMcp(serverFor(key), name, args, await agentToken(key, email))) satisfies BrowserCommand<
    [string, string, string, Record<string, unknown>]
  >,
  localMcp: (async (_, token: string, name: string, args: Record<string, unknown>) =>
    callMcp(serverFor(token), name, args)) satisfies BrowserCommand<
    [string, string, Record<string, unknown>]
  >,
  localStart: (async ({ project }) => {
    const origin = project.vite.resolvedUrls?.local[0];
    if (!origin) throw new Error('Vitest has no dev-server origin for the local server proxy.');
    const server = await startLocalServer(origin);
    servers.set(server.token, server);
    return {
      token: server.token,
      folder: server.folder,
      version: server.version,
      port: server.port,
    };
  }) satisfies BrowserCommand,
  localDispose: (async ({ context }, token: string) => {
    const server = serverFor(token);
    try {
      try {
        await server.dispose();
      } finally {
        await providers.get(token)?.close();
      }
    } finally {
      providers.delete(token);
      servers.delete(token);
      sessions.delete(token);
      memberSessions.delete(token);
      agentTokens.delete(token);
      for (const [tag, owner] of routes) if (owner === server) routes.delete(tag);
      if (server.accounts)
        await context.clearCookies({ name: new RegExp(`^${cookiePrefix(server)}`) });
    }
  }) satisfies BrowserCommand<[string]>,
  localStop: (async (_, token: string) => serverFor(token).stop()) satisfies BrowserCommand<
    [string]
  >,
  localRestart: (async (_, token: string, env?: Record<string, string>) => {
    await serverFor(token).restart({ env });
    sessions.delete(token);
    memberSessions.delete(token);
    agentTokens.delete(token);
  }) satisfies BrowserCommand<[string, Record<string, string>?]>,
  localBlockWrites: (async (_, token: string, blocked: boolean) =>
    setLocalWritesBlocked(serverFor(token).folder, blocked)) satisfies BrowserCommand<
    [string, boolean]
  >,
  localRead: (async (_, token: string, path: string) =>
    readFile(await filePath(serverFor(token), path), 'utf8')) satisfies BrowserCommand<
    [string, string]
  >,
  localWrite: (async (_, token: string, path: string, text: string) => {
    await writeFile(await filePath(serverFor(token), path), text, 'utf8');
  }) satisfies BrowserCommand<[string, string, string]>,
  localLink: (async (_, token: string, target: string, path: string) => {
    const server = serverFor(token);
    await symlink(await filePath(server, target), await filePath(server, path));
  }) satisfies BrowserCommand<[string, string, string]>,
  localCharts: (async (_, token: string) =>
    (await readdir(resolve(serverFor(token).folder, 'charts'))).sort()) satisfies BrowserCommand<
    [string]
  >,
};

/** Routes the tag in a proxied editor page to the server that rendered it. */
function registerPageTag(response: NodeJS.ReadableStream, server: LocalServer) {
  let page = '';
  response.on('data', (chunk: Buffer) => {
    page += chunk.toString('utf8');
  });
  response.on('end', () => {
    const content = page.match(/<meta name="openstudio-server" content="([^"]*)">/)?.[1];
    const tag: ServerTag | null = content ? JSON.parse(content.replace(/&quot;/g, '"')) : null;
    if (tag) routes.set(tag.token, server);
  });
}

/**
 * The server a proxied request belongs to: by its key or session tag, or, for a page request
 * that carries only cookies (the account menu's sign-out), by the one accounts server whose
 * prefixed session cookies it sends.
 */
function serverOfRequest(request: IncomingMessage): LocalServer | undefined {
  const token = request.headers['x-openstudio-token'];
  if (typeof token === 'string') return routes.get(token) ?? servers.get(token);
  const names = (request.headers.cookie ?? '')
    .split(';')
    .map((cookie) => cookie.trim().split('=')[0] ?? '');
  const owners = [...servers.values()].filter(
    (server) => server.accounts && names.some((name) => name.startsWith(cookiePrefix(server))),
  );
  return owners.length === 1 ? owners[0] : undefined;
}

/** Selects each request's server and isolates the browser jar's accounts cookies. */
export const localServerProxy: ProxyOptions = {
  target: 'http://127.0.0.1',
  configure(proxy) {
    proxy.on('proxyRes', (response, request) => {
      const server = requestServers.get(request);
      // A token or CSRF refresh reads a new tag from the page; route that tag to the same server.
      // The body is read here as it streams to the browser, which can only send the new tag after
      // it has received the whole page.
      if (server && pageRequests.has(request)) registerPageTag(response, server);
      if (server?.accounts && response.headers['set-cookie'])
        response.headers['set-cookie'] = response.headers['set-cookie'].map((cookie) =>
          cookie.replace(/^([^=]+)=/, `${cookiePrefix(server)}$1=`),
        );
    });
    proxy.on('error', (error, _request, response) => {
      if ('code' in error && error.code === 'ECONNREFUSED') response.destroy(error);
    });
    proxy.before('web', 'stream', (request, response, options) => {
      const server = serverOfRequest(request);
      if (!server) {
        response.writeHead(503);
        response.end('No local test server matches this request.');
        return true;
      }
      // The cookie rewrite below removes what found the server, so the response looks it up here.
      requestServers.set(request, server);
      if (server.accounts) {
        request.headers.cookie = (request.headers.cookie ?? '')
          .split(';')
          .map((cookie) => cookie.trim())
          .filter((cookie) => cookie.startsWith(cookiePrefix(server)))
          .map((cookie) => cookie.slice(cookiePrefix(server).length))
          .join('; ');
      }
      if (request.url?.startsWith('/_studio/__served-page')) {
        pageRequests.add(request);
        request.url = '/index.html';
      }
      request.headers.origin = server.publicOrigin;
      request.headers.host = new URL(server.origin).host;
      options.target = new URL(server.origin);
    });
  },
};
