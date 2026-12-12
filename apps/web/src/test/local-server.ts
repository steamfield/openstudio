/** Browser-side helpers backed by Vitest's typed Node commands. */

import type { ServerTag } from '@openstudio/library/location';
import type { ChartMeta } from '@openstudio/library/types';
import { onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';
import type { ProviderRequest, ProviderResponse } from './fake-provider';
import type { Accounts, AddedMember, LinkFields } from './local-server-process';

/** Options for the spawned accounts process and external provider fake. */
export interface AccountsOptions {
  as?: 'admin' | 'member';
  provider?: true;
  publicUrl?: 'localhost';
  env?: Record<string, string>;
}
/** Historical usage addressed by fixture member email. */
export interface UsageSeed {
  email: string;
  provider: string;
  model: string;
  weeksAgo: number;
  inputTokens: number;
  outputTokens: number;
}

type LocalTag = ServerTag & { port: number };

/**
 * Sends the editor's `./` page fetch, which a token or CSRF refresh makes, to the served page of
 * the server `key` names while `serving()` is true, so the refresh reads that server's current
 * tag. Installed before the app opens its store, which keeps the fetch it finds. Returns the
 * restore.
 */
function routeServedPage(key: string, serving: () => boolean = () => true): () => void {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    input === './' && serving()
      ? originalFetch('/_studio/__served-page', {
          ...init,
          headers: { ...Object.fromEntries(new Headers(init?.headers)), 'X-OpenStudio-Token': key },
        })
      : originalFetch(input, init);
  return () => {
    globalThis.fetch = originalFetch;
  };
}

declare module 'vitest/browser' {
  interface BrowserCommands {
    accountsStart(
      options?: Omit<AccountsOptions, 'as'>,
    ): Promise<{ key: string; accounts?: Accounts }>;
    providerQueue(key: string, path: string, response: ProviderResponse): Promise<void>;
    providerRequests(key: string): Promise<ProviderRequest[]>;
    accountsSeedUsage(key: string, entries: UsageSeed[]): Promise<void>;
    accountsRequest(
      key: string,
      email: string,
      path: string,
      init: RequestInit,
    ): Promise<{ status: number; body: unknown }>;
    accountsMcp(
      key: string,
      email: string,
      tool: string,
      args: Record<string, unknown>,
    ): Promise<unknown>;
    accountsSignIn(key: string, email: string): Promise<ServerTag>;
    accountsSignOut(key: string, email: string): Promise<void>;
    accountsCharts(key: string): Promise<{ charts: ChartMeta[]; misnamed: string[] }>;
    accountsAddMember(
      key: string,
      member: AddedMember,
    ): Promise<{ email: string; password: string }>;
    accountsUseLink(
      key: string,
      url: string,
      fields: LinkFields,
    ): Promise<{ status: number; location: string | null }>;
    localMcp(token: string, name: string, args: Record<string, unknown>): Promise<unknown>;
    localStart(): Promise<LocalTag>;
    localDispose(token: string): Promise<void>;
    localStop(token: string): Promise<void>;
    localRestart(token: string, env?: Record<string, string>): Promise<void>;
    localBlockWrites(token: string, blocked: boolean): Promise<void>;
    localRead(token: string, path: string): Promise<string>;
    localWrite(token: string, path: string, text: string): Promise<void>;
    localLink(token: string, target: string, path: string): Promise<void>;
    localCharts(token: string): Promise<string[]>;
  }
}

/** Starts a token-mode server and registers its cleanup before returning its helpers.
 * @throws Command or network errors when the server cannot start or answer a request.
 */
export async function localServer() {
  const tag = await commands.localStart();
  const meta = document.createElement('meta');
  meta.name = 'openstudio-server';
  meta.content = JSON.stringify({ token: tag.token, folder: tag.folder, version: tag.version });
  // Until a restart changes the token, a refresh sees the test page, as tests that answer the
  // page fetch themselves expect.
  let pageServed = false;
  const restoreFetch = routeServedPage(tag.token, () => pageServed);
  onTestFinished(async () => {
    meta.remove();
    restoreFetch();
    await commands.localDispose(tag.token);
  });
  document.head.append(meta);
  // `tag.token` stays the Node-side key for this server; `token` follows a restart's rotation.
  let token = tag.token;
  return {
    ...tag,
    /** The token the server accepts now, which changes after {@link restartWithToken}. */
    get token() {
      return token;
    },
    mcp: (name: string, args: Record<string, unknown>) => commands.localMcp(tag.token, name, args),
    async blockWrites() {
      onTestFinished(() => commands.localBlockWrites(tag.token, false));
      await commands.localBlockWrites(tag.token, true);
    },
    readFile: (path: string) => commands.localRead(tag.token, path),
    writeFile: (path: string, text: string) => commands.localWrite(tag.token, path, text),
    link: (target: string, path: string) => commands.localLink(tag.token, target, path),
    listCharts: () => commands.localCharts(tag.token),
    stop: () => commands.localStop(tag.token),
    restart: () => commands.localRestart(tag.token),
    /**
     * Stops the server, replaces its folder's token file with a new random token and starts it
     * again, as a person who rotates the token does. The editor's next refresh reads the new
     * token from the restarted server's page; `request` and `token` use it at once. Each call
     * draws its own token, so parallel workers never share one in the proxy's routes.
     * @returns The new token.
     * @throws Command, filesystem or HTTP errors when the server cannot stop, be rewritten,
     * start or serve its page.
     */
    async restartWithToken() {
      const next = randomToken();
      await commands.localStop(tag.token);
      await commands.localWrite(tag.token, '.openstudio/token', `${next}\n`);
      await commands.localRestart(tag.token);
      // Reading the restarted page through the proxy routes the new token to this server, so a
      // helper request can carry it before the editor has refreshed.
      const page = await fetch('/_studio/__served-page', {
        headers: { 'X-OpenStudio-Token': tag.token },
      });
      const html = await page.text();
      if (!page.ok || !html.includes(next))
        throw new Error(`The restarted server's page (HTTP ${page.status}) lacks the new token.`);
      token = next;
      pageServed = true;
      return next;
    },
    request: (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('X-OpenStudio-Token', token);
      return fetch(`/_studio/v1${path}`, { ...init, headers });
    },
  };
}

/** A 64-character hex token, the shape `openstudio local` writes. */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Starts an accounts server as Ada or Bea and routes page-tag refreshes within this test iframe.
 * @throws Command, HTTP or network errors when startup, sign-in or a helper request fails.
 */
export async function accountsServer(options: AccountsOptions = {}) {
  const { key, accounts } = await commands.accountsStart(options);
  const meta = document.createElement('meta');
  const restoreFetch = routeServedPage(key);
  onTestFinished(async () => {
    meta.remove();
    restoreFetch();
    await commands.localDispose(key);
  });
  if (!accounts) throw new Error('The accounts server did not return member credentials.');
  let tag = await commands.accountsSignIn(key, accounts[options.as ?? 'admin'].email);
  meta.name = 'openstudio-server';
  meta.content = JSON.stringify(tag);
  document.head.append(meta);
  return {
    key,
    accounts,
    provider: {
      queue: (path: string, response: ProviderResponse) =>
        commands.providerQueue(key, path, response),
      requests: () => commands.providerRequests(key),
    },
    seedUsage: (entries: UsageSeed[]) => commands.accountsSeedUsage(key, entries),
    /** Stops the server process, so the page's next request fails at the network. */
    stop: () => commands.localStop(key),
    async restart(restartOptions: { env?: Record<string, string> } = {}) {
      await commands.localRestart(key, restartOptions.env);
      tag = await commands.accountsSignIn(key, accounts[options.as ?? 'admin'].email);
      meta.content = JSON.stringify(tag);
    },
    get token() {
      return tag.token;
    },
    get folder() {
      return tag.folder;
    },
    get version() {
      return tag.version;
    },
    get mode() {
      return tag.mode;
    },
    as: (email: string) => ({
      request: (path: string, init: RequestInit = {}) =>
        commands.accountsRequest(key, email, path, init),
      mcp: (tool: string, args: Record<string, unknown>) =>
        commands.accountsMcp(key, email, tool, args),
    }),
    addMember: (member: AddedMember) => commands.accountsAddMember(key, member),
    useLink: (url: string, fields: LinkFields) => commands.accountsUseLink(key, url, fields),
    signIn: (email: string) => commands.accountsSignIn(key, email),
    signOut: (email: string) => commands.accountsSignOut(key, email),
    listCharts: () => commands.accountsCharts(key),
    request: (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (!headers.has('X-OpenStudio-Token')) headers.set('X-OpenStudio-Token', tag.token);
      return fetch(`/_studio/v1${path}`, { ...init, headers });
    },
  };
}
