/** Local-mode command, filesystem setup and process lifecycle. */

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import { access, readFile, realpath } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { newProject, serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { StoreFullError } from '@openstudio/library/errors';
import { type DestinationStream, multistream } from 'pino';
import { type AppOptions, createApp } from './app';
import type { AssetSource } from './assets';
import { createFileStore, type FileStore } from './file-store/file-store';
import { FolderLockedError, takeFolderLock } from './file-store/folder-lock';
import { watchCharts } from './file-store/watch';
import { FONT_FACES } from './fonts';
import { openLogFiles } from './log-files';
import { createLogger, LOG_LEVELS, type Logger, type LogLevel } from './logging';
import { createRenderDeps } from './mcp/render';
import { type PublicSite, PublicUrlError, parsePublicUrl, type Site } from './public-url';
import { startServer } from './server';
import { readOrCreateToken } from './token';

export interface LocalArgs {
  folder: string;
  port: number;
  open: boolean;
  token: boolean;
  host: string;
  devProxy?: string;
  logLevel?: LogLevel;
  logMcpArgs?: boolean;
  /** Public mode's site, from --public-url or OPENSTUDIO_PUBLIC_URL; omitted in local mode. */
  publicUrl?: PublicSite;
  /** Present only when --trust-proxy or OPENSTUDIO_TRUST_PROXY=1 asks to believe forwarded headers. */
  trustProxy?: true;
  /** The token from OPENSTUDIO_TOKEN; omitted when the folder's token file is used. */
  tokenValue?: string;
}

export class UsageError extends Error {
  override name = 'UsageError';
}

const USAGE_HINT = 'Use openstudio local [folder] [--port 6170].';
const HOST_REFUSAL = 'Local mode listens on this computer only. Use --host 127.0.0.1.';

/**
 * Resolves local and public settings without touching the filesystem.
 * @throws {UsageError} When a command, flag or environment setting is invalid.
 */
export function parseLocalArgs(argv: string[], env: Record<string, string | undefined>): LocalArgs {
  if (argv[0] !== 'local') throw new UsageError(`Choose the local command. ${USAGE_HINT}`);
  let parsed: ReturnType<typeof localOptions>;
  try {
    parsed = localOptions(argv.slice(1));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw argumentError(error);
  }
  const { values, positionals } = parsed;
  if (positionals.length > 1 || positionals[0] === '')
    throw new UsageError(`Choose one non-empty folder. ${USAGE_HINT}`);
  const port = parsePort(values.port ?? '6170');
  const host = parseHost(values.host ?? '127.0.0.1', env.OPENSTUDIO_DOCKER);
  const devProxy = values['dev-proxy'];
  if (devProxy !== undefined) validateProxy(devProxy);
  const publicSettings = publicOptions(values, env);
  return {
    folder: resolve(positionals[0] ?? join(env.HOME || homedir(), 'OpenStudio')),
    port,
    open: !values['no-open'],
    token: !!(values.token || publicSettings.publicUrl || publicSettings.tokenValue),
    host,
    ...publicSettings,
    ...logOptions(values, env.OPENSTUDIO_LOG_LEVEL),
    ...(devProxy === undefined ? {} : { devProxy }),
  };
}

/**
 * Resolves optional public settings, with flags taking precedence over the environment.
 * @throws {UsageError} When a public URL, token or proxy setting is invalid.
 */
function publicOptions(
  values: { 'public-url'?: string; 'trust-proxy'?: boolean },
  env: Record<string, string | undefined>,
): Pick<LocalArgs, 'publicUrl' | 'trustProxy' | 'tokenValue'> {
  const url = values['public-url'] ?? (env.OPENSTUDIO_PUBLIC_URL || undefined);
  const tokenValue = env.OPENSTUDIO_TOKEN || undefined;
  if (tokenValue !== undefined && !/^[A-Za-z0-9._~+/=-]{32,}$/.test(tokenValue))
    throw new UsageError(
      'OPENSTUDIO_TOKEN needs at least 32 letters, digits or . _ ~ + / = - characters.',
    );
  const proxy = values['trust-proxy'] ? '1' : env.OPENSTUDIO_TRUST_PROXY || undefined;
  if (proxy !== undefined && proxy !== '1' && proxy !== '0')
    throw new UsageError('Set OPENSTUDIO_TRUST_PROXY to 1 or 0.');
  if (proxy === '1' && url === undefined)
    throw new UsageError('--trust-proxy needs --public-url (OPENSTUDIO_PUBLIC_URL).');
  return {
    ...(url === undefined ? {} : { publicUrl: publicUrlSetting(url) }),
    ...(proxy === '1' ? { trustProxy: true } : {}),
    ...(tokenValue === undefined ? {} : { tokenValue }),
  };
}

/**
 * Maps a public URL refusal to the command's fixed usage sentence.
 * @throws {UsageError} When the setting is not an http or https origin.
 */
function publicUrlSetting(text: string): PublicSite {
  try {
    return parsePublicUrl(text);
  } catch (error) {
    if (!(error instanceof PublicUrlError)) throw error;
    throw new UsageError(
      'Choose an http or https address with no path for --public-url (OPENSTUDIO_PUBLIC_URL).',
      { cause: error },
    );
  }
}

function argumentError(error: Error): UsageError {
  const option = error.message.match(/'(\S+?)(?:[ '])/u)?.[1] ?? 'unknown';
  if ('code' in error && error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION')
    return new UsageError(`Unknown option ${option}. ${USAGE_HINT}`, { cause: error });
  if ('code' in error && error.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE')
    return new UsageError(
      `Option ${option} ${['--no-open', '--token', '--log-mcp-args', '--trust-proxy'].includes(option) ? 'does not take' : 'needs'} a value. ${USAGE_HINT}`,
      { cause: error },
    );
  return new UsageError(`Invalid arguments. ${USAGE_HINT}`, { cause: error });
}

function parsePort(text: string): number {
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 65_535)
    throw new UsageError(`Choose a port from 1 to 65535 with --port. ${USAGE_HINT}`);
  return Number(text);
}

function parseHost(host: string, docker: string | undefined): string {
  if (host !== '127.0.0.1' && !(host === '0.0.0.0' && docker === '1'))
    throw new UsageError(HOST_REFUSAL);
  return host;
}

/** The options `openstudio local` accepts. The configuration reference documents each one but `dev-proxy`. */
export const LOCAL_OPTIONS = {
  port: { type: 'string' },
  'no-open': { type: 'boolean' },
  token: { type: 'boolean' },
  host: { type: 'string' },
  'dev-proxy': { type: 'string' },
  'log-level': { type: 'string' },
  'log-mcp-args': { type: 'boolean' },
  'public-url': { type: 'string' },
  'trust-proxy': { type: 'boolean' },
} as const;

function localOptions(args: string[]) {
  return parseArgs({ args, allowPositionals: true, strict: true, options: LOCAL_OPTIONS });
}

/**
 * Resolves logging flags and the optional environment level.
 * @throws {UsageError} When the selected log level is unknown.
 */
function logOptions(values: { 'log-level'?: string; 'log-mcp-args'?: boolean }, envLevel?: string) {
  const level = values['log-level'] ?? (envLevel || undefined);
  if (level !== undefined && !isLogLevel(level))
    throw new UsageError(`Choose --log-level ${LOG_LEVELS.join('|')}. ${USAGE_HINT}`);
  return {
    ...(isLogLevel(level) ? { logLevel: level } : {}),
    ...(values['log-mcp-args'] ? { logMcpArgs: true } : {}),
  };
}

function isLogLevel(value: string | undefined): value is LogLevel {
  return LOG_LEVELS.some((level) => level === value);
}

function validateProxy(value: string): void {
  try {
    const url = new URL(value);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password)
      return;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  throw new UsageError(`Choose an http or https origin with --dev-proxy. ${USAGE_HINT}`);
}

/** Builds the complete startup message for the selected mode and token source. */
export function startLines(args: {
  version: string;
  folder: string;
  charts: number;
  port: number;
  token?: string;
  folderLabel?: string;
  docker?: boolean;
  site?: Site;
  tokenSource?: 'env' | 'file';
}): string[] {
  if (args.site) return publicStartLines(args, args.site);
  const editorToken = args.tokenSource === 'env' ? undefined : args.token;
  const bearer = args.tokenSource === 'env' ? '$OPENSTUDIO_TOKEN' : args.token;
  const containerNote = args.docker ? ' (container port; use the host port you mapped)' : '';
  return [
    `OpenStudio ${args.version}, local mode`,
    `Charts   ${join(args.folderLabel ?? args.folder, 'charts')} (${args.charts} ${args.charts === 1 ? 'chart' : 'charts'})`,
    `Editor   ${editorUrl(args.port, editorToken)}${args.token ? containerNote : ''}`,
    ...(args.tokenSource === 'env'
      ? [`Sign in  http://127.0.0.1:${args.port}/?token=<OPENSTUDIO_TOKEN>${containerNote}`]
      : []),
    ...(args.docker && !args.token
      ? ['MCP needs --token in Docker.']
      : [
          `MCP      http://127.0.0.1:${args.port}/mcp`,
          `claude mcp add --transport http openstudio http://127.0.0.1:${args.port}/mcp${args.token ? ` --header "Authorization: Bearer ${bearer}"` : ''}`,
        ]),
    `Logs     ${join(args.docker ? (args.folderLabel ?? args.folder) : args.folder, '.openstudio/logs')}`,
    args.docker
      ? `The container listens on all its interfaces. A -p 127.0.0.1:<host-port>:${args.port} mapping keeps it on this computer. Press Ctrl+C to stop.`
      : 'Only this computer can connect. Press Ctrl+C to stop.',
  ];
}

/** Builds public startup lines without exposing a token supplied through the environment. */
function publicStartLines(args: Parameters<typeof startLines>[0], site: Site): string[] {
  const bearer = args.tokenSource === 'env' ? '$OPENSTUDIO_TOKEN' : args.token;
  return [
    `OpenStudio ${args.version}, public mode`,
    `Charts   ${join(args.folderLabel ?? args.folder, 'charts')} (${args.charts} ${args.charts === 1 ? 'chart' : 'charts'})`,
    `Editor   ${editorUrl(args.port, undefined, site)}`,
    `Sign in  ${args.tokenSource === 'env' ? 'with the token in OPENSTUDIO_TOKEN' : editorUrl(args.port, args.token, site)}`,
    `MCP      ${site.origin}/mcp`,
    `claude mcp add --transport http openstudio ${site.origin}/mcp --header "Authorization: Bearer ${bearer}"`,
    `Logs     ${join(args.docker ? (args.folderLabel ?? args.folder) : args.folder, '.openstudio/logs')}`,
    ...(site.secure && !site.trustProxy
      ? [
          "The sign-in cookie needs HTTPS. Put a TLS proxy in front, such as the compose file's proxy profile, and set OPENSTUDIO_TRUST_PROXY=1.",
        ]
      : []),
    'Anyone with the token can use this server. Press Ctrl+C to stop.',
  ];
}

/** Builds an editor address, optionally carrying the folder token for sign-in. */
function editorUrl(port: number, token?: string, site?: Site): string {
  return `${site?.origin ?? `http://127.0.0.1:${port}`}/${token === undefined ? '' : `?token=${encodeURIComponent(token)}`}`;
}

export function folderFailure(path: string, error: unknown): never {
  if (error instanceof StoreFullError)
    throw new UsageError(`The chart folder ${path} is full. Free some space and start again.`, {
      cause: error,
    });
  const permission = hasCode(error, 'EACCES') || hasCode(error, 'EPERM');
  if (permission && error instanceof Error && 'syscall' in error && error.syscall === 'scandir')
    throw new UsageError(`Cannot read ${join(path, 'charts')}. Fix its permissions.`, {
      cause: error,
    });
  if (!permission && !hasCode(error, 'EROFS') && !hasCode(error, 'ENOTDIR')) throw error;
  throw new UsageError(`Cannot write to ${path}. Choose a folder you can write to.`, {
    cause: error,
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_MS = 30 * DAY_MS;

function openLocalStore(folder: string, logger: Logger): Promise<FileStore> {
  return createFileStore(folder, {
    logger,
    now: Date.now,
    seed: async (store) => {
      const project = newProject(structuredClone(revenueSpec));
      await store.put(
        { meta: recordFor(project, null, Date.now()), body: serializeProject(project) },
        { expectedRevision: null },
      );
    },
  });
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (hasCode(error, 'ESRCH')) return false;
    if (hasCode(error, 'EPERM')) return true;
    throw error;
  }
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function openEditor(url: string): void {
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [url], { stdio: 'ignore', detached: true });
  // Browser opening is optional: a missing opener leaves the printed URL usable.
  child.on('error', () => child.unref());
  child.unref();
}

/**
 * Returns OPENSTUDIO_TOKEN when set, leaving the token file untouched; otherwise reads or
 * creates the folder's token file.
 * @throws {UsageError} When the folder token cannot be read or created.
 */
async function localToken(args: LocalArgs, folder: string): Promise<string> {
  return (
    args.tokenValue ??
    (await readOrCreateToken(folder).catch((error: unknown) => {
      throw new UsageError(
        `Cannot read ${join(folder, '.openstudio/token')}. Delete it or fix its permissions.`,
        { cause: error },
      );
    }))
  );
}

/** Prints the listening server's addresses and opens the editor only in local mode. */
function announceStart(
  args: LocalArgs,
  server: { folder: string; charts: number; port: number; token: string; site?: Site },
): void {
  const token = args.token ? server.token : undefined;
  process.stdout.write(
    `${startLines({
      ...server,
      version: APP_VERSION,
      token,
      folderLabel: process.env.OPENSTUDIO_FOLDER_LABEL,
      docker: process.env.OPENSTUDIO_DOCKER === '1',
      tokenSource: args.tokenValue === undefined ? 'file' : 'env',
    }).join('\n')}\n`,
  );
  if (args.open && !server.site) openEditor(editorUrl(server.port, token));
}

async function main(embedded?: ReadonlyMap<string, Uint8Array<ArrayBuffer>>): Promise<void> {
  const args = parseLocalArgs(process.argv.slice(2), process.env);

  const lock = await takeFolderLock(args.folder, {
    pid: process.pid,
    hostname: hostname(),
    isRunning,
  }).catch((error: unknown) => folderFailure(args.folder, error));
  let logs: Awaited<ReturnType<typeof openLogFiles>> | undefined;
  let store: FileStore | undefined;
  let watcher: ReturnType<typeof watchCharts> | undefined;
  const events = new AbortController();
  try {
    const folder = await realpath(args.folder);
    logs = await openLogFiles(folder, { level: args.logLevel ?? 'info', now: Date.now });
    let secret: string | undefined;
    const redact = (stream: DestinationStream): DestinationStream => ({
      write(line) {
        stream.write(secret ? line.replaceAll(secret, '[redacted]') : line);
      },
    });
    const destination = multistream([
      ...logs.streams.map((entry) => ({ ...entry, stream: redact(entry.stream) })),
      {
        level: 'warn',
        stream: redact({
          write: (line: string) => {
            process.stderr.write(line);
          },
        }),
      },
    ]);
    // Keep every sink eligible: each multistream entry owns its own level threshold.
    const logger = createLogger('trace', destination);
    failureLogs = logs;
    failureLogger = logger;

    store = await openLocalStore(folder, logger).catch((error: unknown) =>
      folderFailure(args.folder, error),
    );
    await store.purge(Date.now() - RETENTION_MS);
    const token = await localToken(args, folder);
    secret = token;
    const site = args.publicUrl
      ? { ...args.publicUrl, trustProxy: args.trustProxy === true }
      : undefined;
    const assets: AppOptions['assets'] =
      args.devProxy === undefined ? localAssets(embedded) : { devProxy: args.devProxy };
    if ('dir' in assets) await checkAssets(assets.dir);
    const app = createApp({
      mode: 'local',
      folder,
      folderLabel: process.env.OPENSTUDIO_FOLDER_LABEL,
      token,
      requireEditorToken: args.token,
      site,
      version: APP_VERSION,
      assets,
      store,
      logger,
      events: { signal: events.signal },
      ...(process.env.OPENSTUDIO_DOCKER === '1' && !args.token
        ? {}
        : {
            mcp: {
              now: Date.now,
              newId: randomUUID,
              origin: `http://127.0.0.1:${args.port}`,
              render: createRenderDeps(
                await Promise.all(
                  FONT_FACES.map(async (face) => ({
                    ...face,
                    data: await readFile(resolve(import.meta.dirname, face.path)),
                  })),
                ),
              ),
              logArgs: args.logMcpArgs,
            },
          }),
    });
    const activeStore = store;
    const activeLogs = logs;
    const folderGone = () => {
      process.stderr.write(`The served folder ${folder} is gone. Restore it and start again.\n`);
      process.exit(1);
    };
    watcher = watchCharts(
      folder,
      (name) => {
        activeStore.changed(name).catch((error: unknown) => {
          if (watcher) watcher.reportError(error);
          else logFailure(error, 'chart refresh failed');
        });
      },
      {
        onError: (error) => logFailure(error, 'chart watcher failed'),
        onRearm: () => logger.warn('chart watcher re-armed'),
        onFolderGone: folderGone,
      },
    );
    const charts = (await store.list()).length;
    let server: Awaited<ReturnType<typeof startServer>>;
    try {
      server = await startServer(app, args.port, args.host);
    } catch (error) {
      if (!hasCode(error, 'EADDRINUSE')) throw error;
      throw new UsageError(`Port ${args.port} is in use. Stop the other program or pass --port.`, {
        cause: error,
      });
    }
    const dailyPurge = setInterval(() => {
      activeStore
        .purge(Date.now() - RETENTION_MS)
        .catch((error: unknown) => logFailure(error, 'purge failed'));
    }, DAY_MS);
    dailyPurge.unref();
    let stopping = false;
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.once(signal, () => {
        if (stopping) return;
        stopping = true;
        clearInterval(dailyPurge);
        watcher?.close();
        events.abort();
        const deadline = setTimeout(() => {
          logFailure(new Error('Shutdown did not finish within five seconds.'), 'close timed out');
          process.exit(1);
        }, 5_000);
        deadline.unref();
        server
          .close()
          .then(() => activeStore.close())
          .finally(() => lock.release())
          .then(() => closeLogFiles(activeLogs))
          .then(
            () => process.exit(0),
            (error: unknown) => {
              logFailure(error, 'close failed');
              closeLogFiles(activeLogs).then(
                () => process.exit(1),
                (failure: unknown) => {
                  process.stderr.write(
                    `Could not close log files: ${failure instanceof Error ? failure.name : typeof failure}\n`,
                  );
                  process.exit(1);
                },
              );
            },
          );
      });
    }
    announceStart(args, { folder, charts, port: server.port, token, site });
  } catch (error) {
    watcher?.close();
    events.abort();
    try {
      await store?.close();
    } finally {
      await lock.release();
    }
    throw error;
  }
}

async function checkAssets(path: string): Promise<void> {
  try {
    await access(join(path, 'index.html'), constants.R_OK);
  } catch (error) {
    throw new UsageError(
      `Editor files not found at ${path}. Run bun run build or set OPENSTUDIO_ASSETS.`,
      { cause: error },
    );
  }
}

let failureLogger: Logger | undefined;
let failureLogs: Awaited<ReturnType<typeof openLogFiles>> | undefined;

async function closeLogFiles(logs: Awaited<ReturnType<typeof openLogFiles>>): Promise<void> {
  // Once closing starts, report failures through stderr rather than the closing streams.
  failureLogger = undefined;
  failureLogs = undefined;
  await logs.close();
}

function logFailure(error: unknown, message: string): void {
  const logger =
    failureLogger ??
    createLogger('error', {
      write: (line: string) => {
        process.stderr.write(line);
      },
    });
  logger.error(
    {
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
      stack:
        error instanceof Error
          ? error.stack
              ?.split('\n')
              .filter((line) => /^\s+at\s/.test(line))
              .join('\n')
          : undefined,
    },
    message,
  );
}

function localAssets(embedded?: ReadonlyMap<string, Uint8Array<ArrayBuffer>>): AssetSource {
  if (process.env.OPENSTUDIO_ASSETS) return { dir: process.env.OPENSTUDIO_ASSETS };
  if (embedded !== undefined) return { embedded };
  const bundled = resolve(import.meta.dirname, 'web');
  return {
    dir: existsSync(join(bundled, 'index.html'))
      ? bundled
      : resolve(import.meta.dirname, '../../web/dist'),
  };
}

export async function run(embedded?: ReadonlyMap<string, Uint8Array<ArrayBuffer>>): Promise<void> {
  if (process.argv.length === 3 && ['--version', '-v'].includes(process.argv[2])) {
    process.stdout.write(`${APP_VERSION}\n`);
    return;
  }
  await main(embedded)
    .catch((error: unknown) => {
      if (error instanceof UsageError || error instanceof FolderLockedError)
        process.stderr.write(`${error.message}\n`);
      else logFailure(error, 'local server failed');
      process.exitCode = 1;
    })
    .finally(async () => {
      if (process.exitCode === 1) {
        if (failureLogs) {
          try {
            await closeLogFiles(failureLogs);
          } catch (error) {
            logFailure(error, 'log close failed');
          }
        }
      }
    });
}

if (import.meta.main) await run();
