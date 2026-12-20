/** Node-side lifecycle shared by Vitest commands and the Playwright fixture. */
import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pollDelay } from 'node:timers/promises';
import type { ServerTag } from '@openstudio/library/location';

const root = resolve(import.meta.dirname, '../../../..');

async function freePort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('No free TCP port was allocated.');
  await new Promise<void>((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

/** Credentials for the two members created through setup and an invite. */
export interface Accounts {
  admin: { email: string; password: string };
  member: { email: string; password: string };
}

/** A session's request cookie and page CSRF value. */
export interface AccountSession {
  cookie: string;
  csrf: string;
}

/** A member accepted through an administrator's invite. */
export interface AddedMember {
  name: string;
  email: string;
  role: 'admin' | 'member';
}

/** The fields accepted by invite and reset forms. */
export interface LinkFields {
  name?: string;
  password: string;
}

/** A temporary server owned by its caller's finalizer. */
export interface LocalServer extends ServerTag {
  accounts?: Accounts;
  readonly demo?: boolean;
  /** Credentials of members created through setup or this fixture's invite helper. */
  accountMembers: Map<string, { email: string; password: string }>;
  /** Signs in a fixture member over HTTP and reads the real page's CSRF value.
   * @throws HTTP, parse or network errors, or an error for an unknown fixture member.
   */
  signIn(email: string): Promise<AccountSession>;
  origin: string;
  publicOrigin: string;
  port: number;
  /** Stops the process while keeping its folder for a restart.
   * @throws Process errors when the child cannot be stopped.
   */
  stop(): Promise<void>;
  /** Restarts on the same port with the same credentials.
   * @throws Process, filesystem or HTTP errors when startup fails.
   */
  restart(options?: {
    folder?: string;
    env?: Record<string, string>;
    publicUrl?: 'localhost';
  }): Promise<void>;
  /** Stops the process and removes the owned temporary folder.
   * @throws Process or filesystem errors when cleanup fails.
   */
  dispose(): Promise<void>;
}

/** Owns a fresh folder and a child process; callers register dispose in their finalizer.
 * @throws Process, filesystem or HTTP errors when startup or accounts setup fails.
 */
export async function startLocalServer(
  devProxy?: string,
  options: {
    assets?: string;
    entry?: string;
    accounts?: true;
    env?: Record<string, string>;
    publicUrl?: 'localhost';
  } = {},
): Promise<LocalServer> {
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'openstudio-local-test-')));
  const accounts = options.accounts
    ? {
        admin: { email: 'ada@example.org', password: 'twelve words are enough' },
        member: { email: 'bea@example.org', password: 'twelve words are enough' },
      }
    : undefined;
  const accountMembers = new Map(
    Object.values(accounts ?? {}).map((member) => [member.email, member]),
  );
  const secret = randomBytes(32).toString('hex');
  let activeFolder = folder;
  let publicHost = options.publicUrl ?? '127.0.0.1';
  let spawnEnv = options.env ?? {};
  let child: ChildProcess | undefined;
  let exited: Promise<void> | undefined;
  let output = '';
  let spawnError: Error | undefined;
  let port: number;

  async function stop() {
    if (!child || !exited) return;
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const deadline = setTimeout(() => child?.kill('SIGKILL'), 7_000);
    try {
      await exited;
    } finally {
      clearTimeout(deadline);
      child = undefined;
      exited = undefined;
    }
  }

  async function startAttempt() {
    output = '';
    spawnError = undefined;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...(options.assets ? { OPENSTUDIO_ASSETS: options.assets } : {}),
    };
    if (accounts) {
      env.OPENSTUDIO_ACCOUNTS = '1';
      env.OPENSTUDIO_SECRET = secret;
      delete env.OPENSTUDIO_TOKEN;
    }
    Object.assign(env, spawnEnv);
    child = spawn(
      'bun',
      [
        options.entry ?? 'apps/api/src/main.ts',
        'local',
        activeFolder,
        '--port',
        String(port),
        '--no-open',
        ...(accounts ? ['--public-url', `http://${publicHost}:${port}`] : []),
        ...(devProxy ? ['--dev-proxy', devProxy] : []),
      ],
      {
        cwd: root,
        stdio: ['ignore', 'pipe', 'pipe'],
        env,
      },
    );
    child.stdout?.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr?.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('error', (error) => {
      spawnError = error;
    });
    exited = new Promise<void>((resolve) => child?.once('close', () => resolve()));
    const deadline = Date.now() + 15_000;
    let lastError: unknown;
    while (Date.now() < deadline) {
      if (spawnError)
        throw new Error('Could not spawn the local test server.', { cause: spawnError });
      if (child.exitCode !== null || child.signalCode !== null)
        throw new Error(`Local test server exited before health: ${output}`);
      try {
        const response = await fetch(`http://127.0.0.1:${port}/_studio/v1/health`, {
          signal: AbortSignal.timeout(1_000),
        });
        if (response.ok && output.includes('Press Ctrl+C to stop.\n')) {
          const health: { version: string } = await response.json();
          return health.version;
        }
        lastError = new Error(`Health returned HTTP ${response.status}.`);
      } catch (error) {
        lastError = error;
      }
      // Poll a condition with a deadline; this delay never stands in for readiness.
      await pollDelay(25);
    }
    throw new Error(`Local test server did not become healthy: ${output}`, { cause: lastError });
  }

  async function start() {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await startAttempt();
      } catch (error) {
        await stop();
        if (
          output !== `Port ${port} is in use. Stop the other program or pass --port.\n` ||
          attempt === 4
        )
          throw error;
        port = await freePort();
      }
    }
    throw new Error('No local server attempt was made.');
  }

  try {
    port = await freePort();
    const version = await start();
    const origin = `http://127.0.0.1:${port}`;
    let publicOrigin = `http://${publicHost}:${port}`;
    if (accounts) await setUpAccounts(origin, folder, accounts, publicOrigin);
    const token = accounts
      ? randomBytes(24).toString('hex')
      : (await readFile(join(folder, '.openstudio/token'), 'utf8')).trim();
    return {
      accounts,
      accountMembers,
      get demo() {
        return spawnEnv.OPENSTUDIO_EDITOR_PATH === '/app/';
      },
      async signIn(email) {
        const credentials = accountMembers.get(email);
        if (!credentials) throw new Error(`No fixture member has email ${email}.`);
        const response = await accountForm(origin, '/sign-in', credentials, publicOrigin);
        return sessionFromCookies(origin, response.headers.getSetCookie());
      },
      folder,
      port,
      token,
      version,
      origin,
      get publicOrigin() {
        return publicOrigin;
      },
      stop,
      async restart(options = {}) {
        await stop();
        activeFolder = options.folder ?? activeFolder;
        publicHost = options.publicUrl ?? publicHost;
        publicOrigin = `http://${publicHost}:${port}`;
        spawnEnv = { ...spawnEnv, ...options.env };
        try {
          await startAttempt();
        } catch (error) {
          await stop();
          throw error;
        }
      },
      async dispose() {
        try {
          await stop();
        } finally {
          await rm(folder, { recursive: true, force: true });
        }
      },
    };
  } catch (error) {
    try {
      await stop();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
    throw error;
  }
}

/** Submits a real account form without following the session-setting redirect.
 * @throws HTTP or network errors when the form is refused.
 */
async function accountForm(
  origin: string,
  path: string,
  fields: Record<string, string>,
  publicOrigin = origin,
) {
  const response = await fetch(`${origin}${path}`, {
    method: 'POST',
    headers: { origin: publicOrigin },
    body: new URLSearchParams(fields),
    redirect: 'manual',
  });
  const demoLanding =
    response.status === 200 &&
    response.headers.getSetCookie().length > 0 &&
    (await response.clone().text()).includes('id="continue" href="/app/');
  if (response.status !== 303 && !demoLanding)
    throw new Error(`${path} returned ${response.status}: ${await response.text()}`);
  return response;
}

/** Resolves a newly issued session from the real editor page.
 * @throws HTTP or parse errors when the session has no accounts page tag.
 */
async function sessionFromCookies(origin: string, cookies: string[]): Promise<AccountSession> {
  const cookie = cookies.map((line) => line.split(';')[0]).join('; ');
  const page = await fetch(`${origin}/index.html`, { headers: { cookie } });
  const html = await page.text();
  const content = html.match(/<meta name="openstudio-server" content="([^"]*)">/)?.[1];
  const tag: ServerTag | null = content ? JSON.parse(content.replace(/&quot;/g, '"')) : null;
  if (!page.ok || tag?.mode !== 'accounts')
    throw new Error(
      `The signed-in page has no accounts tag (HTTP ${page.status}, url ${page.url}, cookie names ${cookies.map((cookie) => cookie.split('=')[0]).join(',')}).`,
    );
  return { cookie, csrf: tag.token };
}

/** Creates Ada's workspace and accepts Ada's invite as Bea, then ends the bootstrap sessions.
 * @throws Filesystem, network or HTTP errors when setup or invite acceptance fails.
 */
async function setUpAccounts(
  origin: string,
  folder: string,
  accounts: Accounts,
  publicOrigin: string,
) {
  const code = (await readFile(join(folder, '.openstudio/setup-code'), 'utf8')).trim();
  const setup = await accountForm(
    origin,
    '/setup',
    {
      code,
      name: 'Ada',
      workspace: 'Metro Desk',
      ...accounts.admin,
    },
    publicOrigin,
  );
  const admin = await sessionFromCookies(origin, setup.headers.getSetCookie());
  const invite = await fetch(`${origin}/_studio/v1/admin/invites`, {
    method: 'POST',
    headers: {
      origin: publicOrigin,
      cookie: admin.cookie,
      'X-OpenStudio-Token': admin.csrf,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: accounts.member.email, role: 'member' }),
  });
  if (invite.status !== 201)
    throw new Error(`Invite returned ${invite.status}: ${await invite.text()}`);
  const { url }: { url: string } = await invite.json();
  const accepted = await accountForm(
    origin,
    new URL(url).pathname,
    {
      name: 'Bea',
      password: accounts.member.password,
    },
    publicOrigin,
  );
  for (const cookie of [
    admin.cookie,
    accepted.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; '),
  ]) {
    const response = await fetch(`${origin}/sign-out`, {
      method: 'POST',
      headers: { origin: publicOrigin, cookie },
      redirect: 'manual',
    });
    if (response.status !== 303) throw new Error(`Bootstrap sign-out returned ${response.status}.`);
  }
}

/** Posts an invite or reset form and ends its issued session without changing the browser's jar.
 * @throws Network or HTTP errors when the request or session cleanup fails.
 * @throws Error when the public URL differs from the fetch origin, or the link is outside this server's invite and reset routes.
 */
export async function useAccountLink(server: LocalServer, url: string, fields: LinkFields) {
  if (server.publicOrigin !== server.origin)
    throw new Error('useLink needs the default public URL.');
  const link = new URL(url);
  if (link.origin !== server.origin || !/^\/(invite|reset)\/[A-Za-z0-9_-]+$/.test(link.pathname))
    throw new Error('Account links must belong to this server.');
  const response = await fetch(link, {
    method: 'POST',
    headers: { origin: server.publicOrigin },
    body: new URLSearchParams({ ...fields }),
    redirect: 'manual',
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) {
    const signedOut = await fetch(`${server.origin}/sign-out`, {
      method: 'POST',
      headers: {
        origin: server.publicOrigin,
        cookie: cookies.map((line) => line.split(';')[0]).join('; '),
      },
      redirect: 'manual',
    });
    if (signedOut.status !== 303) throw new Error(`Link sign-out returned ${signedOut.status}.`);
  }
  return { status: response.status, location: response.headers.get('location') };
}

/** Invites and accepts a member through real forms using an independent Ada session.
 * @throws Network, HTTP or authentication errors when invitation or acceptance fails.
 */
export async function addAccountMember(server: LocalServer, member: AddedMember) {
  if (!server.accounts) throw new Error('Adding a member needs an accounts server.');
  const admin = await server.signIn(server.accounts.admin.email);
  try {
    const response = await fetch(`${server.origin}/_studio/v1/admin/invites`, {
      method: 'POST',
      headers: {
        origin: server.publicOrigin,
        cookie: admin.cookie,
        'X-OpenStudio-Token': admin.csrf,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: member.email, role: member.role }),
    });
    if (response.status !== 201)
      throw new Error(`Invite returned ${response.status}: ${await response.text()}`);
    const { url }: { url: string } = await response.json();
    const password = server.accounts.member.password;
    const result = await useAccountLink(server, url, { name: member.name, password });
    if (result.status !== (server.demo ? 200 : 303))
      throw new Error(`Invite acceptance returned ${result.status}.`);
    const credentials = { email: member.email, password };
    server.accountMembers.set(member.email, credentials);
    return credentials;
  } finally {
    await endAccountSession(server.origin, admin.cookie, server.publicOrigin);
  }
}

/** Ends a helper-owned session after an invite operation.
 * @throws Network or HTTP errors when sign-out fails.
 */
async function endAccountSession(origin: string, cookie: string, publicOrigin: string) {
  const response = await fetch(`${origin}/sign-out`, {
    method: 'POST',
    headers: { origin: publicOrigin, cookie },
    redirect: 'manual',
  });
  if (response.status !== 303)
    throw new Error(`Invite admin sign-out returned ${response.status}.`);
}
