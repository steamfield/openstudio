/**
 * One accounts server per test file for browser tests that leave its themes unchanged.
 *
 * Starting a server costs most of a short test, so a file can share one across the tests that
 * read themes but never keep a change. Each test still gets a fresh page tag and fetch routing,
 * and afterwards the charts `renderStudio` seeded (and the unmount save wrote) are deleted and
 * purged, keeping the sample chart the server writes on first run. The themes, the default theme
 * and the full chart list are then checked against the state the server had right after its
 * seed, so a test that leaves something behind fails by name instead of changing what later
 * tests see. Sessions outlive a test here (only disposing a
 * server clears its cookies), so tests that sign out keep their own `accountsServer()`.
 */
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ServerTag } from '@openstudio/library/location';
import type { ThemeRecord } from '@openstudio/library/theme-types';
import type { ChartMeta } from '@openstudio/library/types';
import { afterAll, expect, onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';

/** What a shared-server test reads about its server. */
export interface SharedAccountsServer {
  /** The command key that addresses this server in `commands.accounts*`. */
  key: string;
  /** The host name the app shows for this server. */
  folder: string;
}

/** The server state a test must leave as it found it. */
interface ServerState {
  themes: ThemeRecord[];
  defaultId: string | null;
  charts: ChartMeta[];
}

/** How Node-side helpers address the server: its key and the admin who signs requests. */
interface ServerAccess {
  key: string;
  admin: string;
}

interface RunningServer extends ServerAccess {
  tag: ServerTag;
  baseline: ServerState;
}

// Purging trash removes charts deleted before this time; every deletion qualifies.
const PURGE_ALL_DELETED = Number.MAX_SAFE_INTEGER;

/** Sends one admin API request from Node and returns its JSON body.
 * @throws Error naming the request and status when the server refuses it.
 */
async function adminRequest(server: ServerAccess, path: string, init: RequestInit = {}) {
  const { status, body } = await commands.accountsRequest(server.key, server.admin, path, init);
  if (status >= 400)
    throw new Error(`${init.method ?? 'GET'} ${path} returned ${status}: ${JSON.stringify(body)}`);
  return body;
}

/** Lists every chart on the server, deleted ones included.
 * @throws Error when the list is refused or is not a chart page.
 */
async function allCharts(server: ServerAccess): Promise<ChartMeta[]> {
  const page = await adminRequest(server, '/charts?includeDeleted=1');
  if (!page || typeof page !== 'object' || !('charts' in page) || !Array.isArray(page.charts))
    throw new Error(`The chart list was not a chart page: ${JSON.stringify(page)}`);
  return page.charts;
}

/** Reads the themes, the default theme and the full chart list.
 * @throws Command or HTTP errors when the server cannot answer.
 */
async function readState(server: ServerAccess): Promise<ServerState> {
  const [{ themes, defaultId }, charts] = await Promise.all([
    commands.accountsThemes(server.key),
    allCharts(server),
  ]);
  return { themes, defaultId, charts };
}

/** Deletes and purges every chart that is not in `keep`, the server's own first-run charts.
 * @throws Error when a deletion or the purge is refused.
 */
async function purgeChartsExcept(server: ServerAccess, keep: readonly ChartMeta[]): Promise<void> {
  const kept = keep.map(({ id }) => id);
  const deletedAt = Date.now();
  const added = (await allCharts(server)).filter(
    ({ id, deletedAt }) => deletedAt === undefined && !kept.includes(id),
  );
  for (const { id } of added)
    await adminRequest(server, `/charts/${id}?at=${deletedAt}`, { method: 'DELETE' });
  await adminRequest(server, '/purge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ before: PURGE_ALL_DELETED, keep: kept }),
  });
}

/** Starts the server, signs Ada in and seeds the themes; `onKey` sees the key before setup can fail.
 * @throws Command errors when startup, sign-in or a seed write fails.
 */
async function startServer(
  themes: readonly StudioTheme[],
  onKey: (key: string) => void,
): Promise<RunningServer> {
  const { key, accounts } = await commands.accountsStart();
  onKey(key);
  if (!accounts) throw new Error('The accounts server did not return member credentials.');
  const tag = await commands.accountsSignIn(key, accounts.admin.email);
  for (const theme of themes) await commands.accountsPutTheme(key, theme);
  const access = { key, admin: accounts.admin.email };
  return { ...access, tag, baseline: await readState(access) };
}

/** Points this test's page at the server: its tag, and the page fetch a CSRF refresh makes. */
function attachPage(server: RunningServer): () => void {
  const meta = document.createElement('meta');
  meta.name = 'openstudio-server';
  meta.content = JSON.stringify(server.tag);
  document.head.append(meta);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    input === './'
      ? originalFetch('/_studio/__accounts-page', {
          ...init,
          headers: {
            ...Object.fromEntries(new Headers(init?.headers)),
            'X-OpenStudio-Token': server.key,
          },
        })
      : originalFetch(input, init);
  return () => {
    meta.remove();
    globalThis.fetch = originalFetch;
  };
}

/**
 * Declares a file-scoped accounts server seeded with `themes` and returns the function each test
 * calls first to use it. The server starts on first use, so a filtered run starts only the
 * servers its tests need, and stops after the file.
 *
 * The returned function must run in the test body, before `renderStudio` and before the test
 * replaces `fetch`: its cleanup is registered with `onTestFinished`, which Vitest runs in reverse
 * order, so it runs after `renderStudio`'s unmount save and after the test restores `fetch`.
 *
 * @throws Command errors when the server cannot start. The returned function throws an
 * assertion error when an earlier test left the server changed, and its cleanup fails the test
 * that changed it.
 */
export function sharedAccountsServer(themes: readonly StudioTheme[] = []) {
  let key: string | undefined;
  let starting: Promise<RunningServer> | undefined;
  afterAll(async () => {
    if (key) await commands.localDispose(key);
  });
  return async function useSharedServer(): Promise<SharedAccountsServer> {
    starting ??= startServer(themes, (started) => {
      key = started;
    });
    const server = await starting;
    expect(
      await readState(server),
      'An earlier test left the shared server changed; this test cannot start from its seed.',
    ).toEqual(server.baseline);
    const detach = attachPage(server);
    onTestFinished(async () => {
      detach();
      await purgeChartsExcept(server, server.baseline.charts);
      expect(
        await readState(server),
        'This test left themes, the default theme or charts changed on the shared server.',
      ).toEqual(server.baseline);
    });
    return { key: server.key, folder: server.tag.folder };
  };
}
