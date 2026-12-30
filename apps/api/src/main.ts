/** Local-mode command, filesystem setup and process lifecycle. */

import { Database } from 'bun:sqlite';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { FolderOnServerError } from '@openstudio/library/folder-settings';
import { type DestinationStream, multistream, type StreamEntry } from 'pino';
import {
  accountsDependencies,
  accountsStartState,
  openAccountsDatabase,
} from './accounts/bootstrap';
import type { AccountsDeps } from './accounts/deps';
import { createLinkMailer } from './accounts/mail';
import { type AppOptions, createApp, type OperationsDeps } from './app';
import type { AssetSource } from './assets';
import { createAttribution } from './attribution/attribution';
import { type Audit, createAudit } from './audit';
import { runEnsure, runStop } from './background/command';
import { attach, ensureServer } from './background/ensure';
import { releaseFolder, removeServerFiles, startServerFiles } from './background/folder-files';
import { createActivity, stopWhenIdle } from './background/idle';
import type { ServerProcesses } from './background/processes';
import { buildId, STARTED_BY_SETTING, startInBackground } from './background/program';
import { writeLastServer, writeServerRecord } from './background/server-record';
import { createShutdown } from './background/shutdown';
import { type Backups, createBackups } from './backup';
import { runBackupCommand } from './backup-command';
import { backupDirectory, backupKeyPath } from './backup-format';
import { startBackupSchedule } from './backup-schedule';
import { type LocalArgs, mcpOrigin, parseLocalArgs, UsageError } from './cli/args';
import { editorUrl, startLines } from './cli/banner';
import { checkAssets } from './cli/check-assets';
import { unreadSettings, withSecretFiles } from './cli/environment';
import { folderFailure } from './cli/folder-failure';
import { helpPage } from './cli/help';
import { runInit } from './cli/init';
import type { LineOutput } from './cli/line-output';
import { localToken } from './cli/local-token';
import { NewerDatabaseError } from './db/migrate';
import type { FileStore } from './file-store/file-store';
import { type FolderLock, FolderLockedError, takeFolderLock } from './file-store/folder-lock';
import { diskPublications } from './file-store/publications';
import { watchCharts } from './file-store/watch';
import { createFolderSettings, type LiveFolderSettings } from './folder-settings/watch';
import { FONT_FACES } from './fonts';
import { createServerGeography } from './geography';
import { openAccountsThemeStore, openLocalStore } from './local-store';
import { openLogFiles } from './log-files';
import { createLogger, type Logger } from './logging';
import { createRenderDeps } from './mcp/render';
import type { Site } from './public-url';
import { diskReaderBase } from './publish/addresses';
import { recoverFiles } from './publish/journal';
import { noteStorageLocation, storageLocation } from './publish/location';
import { withCachePurge } from './publish/purge';
import { s3Publications } from './publish/s3';
import { publicationWriter } from './publish/writer';
import { purgeExpiredCharts } from './retention';
import { listen, type RunningServer } from './server';
import { runStdio } from './stdio/command';
import { readDiskSpace, storageWarning } from './system';
import type { FileThemeStore } from './theme-store/file-theme-store';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const RETENTION_MS = 30 * DAY_MS;
const DEFAULT_PORT = 6170;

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

/** Prints the listening server's addresses and opens the editor only in local mode. */
function announceStart(
  args: LocalArgs,
  server: {
    folder: string;
    charts: number;
    settingsProblem?: string | null;
    port: number;
    token: string;
    site?: Site;
    accounts?: Parameters<typeof startLines>[0]['accounts'];
  },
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

/**
 * Picks the one terminal stream that carries log records, so a collector reading both never sees
 * a record twice: stdout at the configured level when asked for, otherwise warnings on stderr.
 */
function terminalLog(args: LocalArgs): StreamEntry<string | number> {
  if (!args.logStdout)
    return {
      level: 'warn',
      stream: {
        write: (line) => {
          process.stderr.write(line);
        },
      },
    };
  const level = args.logLevel ?? 'info';
  return {
    // multistream has no name for silent; no record reaches an infinite threshold.
    level: level === 'silent' ? Number.POSITIVE_INFINITY : level,
    stream: {
      write: (line) => {
        process.stdout.write(line);
      },
    },
  };
}

/** Replaces credentials in each line, including inside structured string values. */
function redacted(stream: DestinationStream, secrets: string[]): DestinationStream {
  return {
    write(line) {
      stream.write(
        secrets.reduce(
          (text, secret) =>
            text
              .replaceAll(JSON.stringify(secret).slice(1, -1), '[redacted]')
              .replaceAll(secret, '[redacted]'),
          line,
        ),
      );
    },
  };
}

/** Writes the audit trail to its file, and to stdout for a collector, whatever the log level is. */
function processAudit(file: DestinationStream, args: LocalArgs, secrets: string[]): Audit {
  return createAudit(
    redacted(
      {
        write(line) {
          file.write(line);
          if (args.logStdout) process.stdout.write(line);
        },
      },
      secrets,
    ),
  );
}

/** Redacts credentials from every process log sink. */
function processLogger(sinks: StreamEntry<string | number>[], secrets: string[]): Logger {
  const destination = multistream(
    sinks.map((entry) => ({ ...entry, stream: redacted(entry.stream, secrets) })),
  );
  // Keep every sink eligible: each multistream entry owns its own level threshold.
  return createLogger('trace', destination);
}

/** Loads MCP render dependencies when the selected server mode permits agent access.
 * @throws Filesystem errors when the rendering fonts cannot be read.
 */
async function bundledFaces() {
  return Promise.all(
    FONT_FACES.map(async (face) => ({
      ...face,
      data: await readFile(resolve(import.meta.dirname, face.path)),
    })),
  );
}

/** Opens folder defaults only for servers whose users share a folder token.
 * @throws {UsageError} When this version cannot open a server-backed folder.
 * @throws {Error} When the folder cannot be opened.
 */
async function localFolderSettings(folder: string, args: LocalArgs) {
  if (args.accounts) return;
  try {
    return await createFolderSettings(folder, {
      onError: (error) => logFailure(error, 'folder settings refresh failed'),
    });
  } catch (error) {
    if (error instanceof FolderOnServerError) throw new UsageError(error.message, { cause: error });
    throw error;
  }
}

/** Everything the MCP tools need but their origin, which waits for the bound port. */
async function localMcp(
  args: LocalArgs,
  bundled?: Awaited<ReturnType<typeof bundledFaces>>,
): Promise<Omit<NonNullable<AppOptions['mcp']>, 'origin'> | undefined> {
  if (process.env.OPENSTUDIO_DOCKER === '1' && !args.token && !args.accounts) return undefined;
  return {
    newId: randomUUID,
    render: createRenderDeps(bundled ?? (await bundledFaces())),
    logArgs: args.logMcpArgs,
  };
}

/** Load the shared assets and repair any interrupted publication before accepting traffic. */
async function localServices(
  args: LocalArgs,
  folder: string,
  accounts: AccountsDeps | undefined,
  options: Pick<AppOptions, 'assets' | 'themes'> & {
    logger: Logger;
    writer: ReturnType<typeof publicationWriter>;
  },
) {
  if (!accounts || !options.themes) return { mcp: await localMcp(args) };
  const bundled = await bundledFaces();
  const geography = createServerGeography();
  const publishing = args.accounts?.publishing;
  const base = publishing?.bucket?.base ?? diskReaderBase(accounts.site);
  const disk = diskPublications(folder);
  const files = publishing?.bucket ? s3Publications(publishing.bucket) : disk;
  const storage = withCachePurge(files, base, publishing?.purge);
  noteStorageLocation(accounts.db, storageLocation(publishing?.bucket), options.logger);
  await recoverFiles({ db: accounts.db, storage }, options.logger);
  const reader = {
    bundled,
    geography,
    assets: options.assets,
    themes: options.themes,
    base,
    reportUrl: publishing?.reportUrl,
  };
  return {
    geography,
    mcp: await localMcp(args, bundled),
    publishing: {
      writer: options.writer,
      storage,
      ...(publishing?.bucket ? { disk } : {}),
      reader,
      limits: publishing?.limits,
    },
  };
}

interface ServerRuntime {
  now: () => number;
  setInterval(callback: () => void, delay: number): ReturnType<typeof setInterval>;
}

/** Starts the selected server mode and closes its resources on startup failure or shutdown.
 * @throws {UsageError} When configuration, assets, folder access or the listening port is invalid.
 * @throws {FolderLockedError} When another process owns the folder.
 * @throws {NewerDatabaseError} When a newer install wrote the accounts database.
 * @throws Database, filesystem and server errors when startup cannot complete.
 */
async function main(
  embedded: ReadonlyMap<string, Uint8Array<ArrayBuffer>> | undefined,
  runtime: ServerRuntime,
): Promise<void> {
  const env = withSecretFiles(process.env, (path) => readFileSync(path, 'utf8'));
  const args = parseLocalArgs(process.argv.slice(2), env);
  warnUnreadSettings(env);
  let accounts: AccountsDeps | undefined;
  const now = () => accounts?.clock.now() ?? runtime.now();

  const lock = await waitForFolder(args.folder);
  let logs: Awaited<ReturnType<typeof openLogFiles>> | undefined;
  let store: FileStore | undefined;
  let folderSettings: LiveFolderSettings | undefined;
  let watcher: ReturnType<typeof watchCharts> | undefined;
  let db: Database | undefined;
  let themes: FileThemeStore | undefined;
  let server: RunningServer | undefined;
  const startedBy = process.env[STARTED_BY_SETTING] === 'agent' ? 'agent' : 'person';
  const build = buildId(import.meta.path);
  const events = new AbortController();
  try {
    const folder = await realpath(args.folder);
    const lastPort = await startServerFiles(folder, process.pid);
    logs = await openLogFiles(folder, {
      level: args.logLevel ?? 'info',
      now: Date.now,
      audit: args.accounts !== undefined,
    });
    const secrets = [
      args.accounts?.secret,
      args.accounts?.smtp?.auth?.pass,
      args.accounts?.oidc?.clientSecret,
      args.accounts?.firstAdmin?.password,
      args.accounts?.publishing?.originSecret,
      ...bucketSecrets(args),
      args.accounts?.publishing?.purge?.token,
    ].filter((value): value is string => Boolean(value));
    const logger = processLogger([...logs.streams, terminalLog(args)], secrets);
    failureLogs = logs;
    failureLogger = logger;

    folderSettings = await localFolderSettings(folder, args);
    db = openAccountsDatabase(folder, args.accounts, Database);
    store = await openLocalStore(folder, { logger, now, db }).catch((error: unknown) =>
      folderFailure(args.folder, error),
    );
    await store.purge(now() - RETENTION_MS);
    await warnDiskSpace(folder, logger);
    const token = await localToken(args, folder);
    if (token) secrets.push(token);
    const site = args.publicUrl
      ? {
          ...args.publicUrl,
          trustProxy: args.trustProxy === true,
          editorPath: args.accounts?.publishing?.editorPath,
          originSecret: args.accounts?.publishing?.originSecret,
        }
      : undefined;
    let accountStart: Parameters<typeof startLines>[0]['accounts'];
    if (args.accounts && site && db && logs.audit) {
      createAttribution(db, { logger }).prune(
        new Set([
          ...(await store.list({ includeDeleted: true })).map(({ id }) => id),
          ...store.missingIds(),
        ]),
      );
      accounts = await accountsDependencies({
        db,
        site,
        secret: args.accounts.secret,
        sessionHours: args.accounts.sessionHours,
        folder,
        passwords: {
          hash: (password) => Bun.password.hash(password, { algorithm: 'argon2id' }),
          verify: (password, hash) => Bun.password.verify(password, hash),
        },
        audit: processAudit(logs.audit, args, secrets),
        env: process.env,
        fontDirectory: import.meta.dirname,
        now: runtime.now,
      });
      accounts.oidc = args.accounts.oidc;
      accounts.mail = createLinkMailer(args.accounts.smtp, logger);
      accounts.backupKey = randomBytes(32).toString('hex');
      secrets.push(accounts.backupKey);
      accountStart = await accountsStartState(accounts, secrets, args.accounts.firstAdmin);
      themes = await openAccountsThemeStore(folder, accounts, logger).catch((error: unknown) =>
        folderFailure(args.folder, error),
      );
    }
    const assets: AppOptions['assets'] =
      args.devProxy === undefined ? localAssets(embedded) : { devProxy: args.devProxy };
    if ('dir' in assets) await checkAssets(assets.dir);
    const publications = publicationWriter();
    const operations = operationsDependencies(args, {
      folder,
      db,
      store,
      themes,
      logger,
      now,
      publications,
    });
    const activity = createActivity(now);
    const { mcp, ...services } = await localServices(args, folder, accounts, {
      assets,
      themes,
      logger,
      writer: publications,
    });
    const appOptions: AppOptions = {
      ...(accounts ? { mode: 'accounts', accounts } : { mode: 'local', now }),
      themes,
      operations,
      folder,
      folderLabel: process.env.OPENSTUDIO_FOLDER_LABEL,
      folderSettings,
      token,
      requireEditorToken: args.token,
      site,
      version: APP_VERSION,
      assets,
      store,
      logger,
      events: { signal: events.signal },
      identity: { folder, build },
      activity,
      ...services,
    };
    const activeStore = store;
    const activeLogs = logs;
    const folderGone = () => {
      process.stderr.write(`The served folder ${folder} is gone. Restore it and start again.\n`);
      forceExit(lock, args.folder);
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
    server = await listenForLocal(
      args,
      (port) =>
        createApp({ ...appOptions, mcp: mcp && { ...mcp, origin: mcpOrigin({ ...args, port }) } }),
      lastPort,
    );
    const activeServer = server;
    const activeThemes = themes;
    await writeBackupKey(accounts, args.folder, server.port);
    writeLastServer(folder, { pid: process.pid, port: server.port });
    const dailyPurge = runtime.setInterval(() => {
      purgeExpiredCharts(
        activeStore,
        now() - RETENTION_MS,
        accounts ? createAttribution(accounts.db, { logger }) : undefined,
      ).catch((error: unknown) => logFailure(error, 'purge failed'));
      activeThemes?.sweep().catch((error: unknown) => logFailure(error, 'theme sweep failed'));
      void warnDiskSpace(folder, logger);
    }, DAY_MS);
    dailyPurge.unref();
    const scheduledBackups = scheduleBackups(args, operations, {
      now,
      audit: accounts?.audit,
      logger,
    });
    const shutDown = createShutdown({
      stopWork() {
        for (const timer of [dailyPurge, idleCheck]) clearInterval(timer);
        scheduledBackups?.stop();
        folderSettings?.close();
        watcher?.close();
        events.abort();
      },
      close: () =>
        activeServer
          .close()
          .then(() => activeThemes?.close())
          .finally(() => db?.close())
          .then(() => activeStore.close())
          .finally(() => releaseFolder(lock, args.folder)),
      closeLogs: () => closeLogFiles(activeLogs),
      logFailure,
      printError: TERMINAL.stderr,
      forceExit: () => forceExit(lock, args.folder),
      exit: (status) => process.exit(status),
    });
    const idleCheck =
      startedBy === 'agent'
        ? stopWhenIdle(activity, { setInterval: runtime.setInterval, stop: shutDown })
        : undefined;
    for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, shutDown);
    // After the signal handlers, so whoever finds the record can already stop the server cleanly.
    writeServerRecord({
      url: `http://127.0.0.1:${server.port}`,
      pid: process.pid,
      folder,
      version: APP_VERSION,
      build,
      startedBy,
    });
    announceStart(args, {
      folder,
      charts,
      port: server.port,
      token,
      site,
      accounts: accountStart,
      settingsProblem: folderSettings?.current().problem,
    });
  } catch (error) {
    folderSettings?.close();
    watcher?.close();
    events.abort();
    try {
      await server?.close();
      await themes?.close();
      await store?.close();
    } finally {
      db?.close();
      await releaseFolder(lock, args.folder);
    }
    throw error;
  }
}

/**
 * Listens on the port that was asked for. `auto` keeps the folder's last port when it is free, so
 * an open tab and the browser's storage for it still match, then tries 6170, then any free port.
 * @throws {UsageError} When a port that was asked for by number is taken.
 */
async function listenForLocal(
  args: LocalArgs,
  appFor: Parameters<typeof listen>[0],
  lastPort: number | null,
): Promise<RunningServer> {
  const ports =
    args.port === 'auto'
      ? [...(lastPort === null ? [] : [lastPort]), DEFAULT_PORT, 0]
      : [args.port];
  try {
    return await listen(appFor, ports, args.host);
  } catch (error) {
    if (!hasCode(error, 'EADDRINUSE')) throw error;
    throw new UsageError(`Port ${args.port} is in use. Stop the other program or pass --port.`, {
      cause: error,
    });
  }
}

/** The bucket's key pair, which role credentials don't have. */
function bucketSecrets(args: LocalArgs): string[] {
  const credentials = args.accounts?.publishing?.bucket?.credentials;
  return credentials && credentials !== 'aws'
    ? [credentials.secretAccessKey, credentials.accessKeyId]
    : [];
}

/** Writes credentials only for the listening accounts server.
 * @throws Filesystem errors when private credentials cannot be replaced.
 */
async function writeBackupKey(accounts: AccountsDeps | undefined, folder: string, port: number) {
  if (!accounts) return;
  const path = backupKeyPath(folder);
  await rm(path, { force: true });
  await writeFile(
    path,
    JSON.stringify({
      url: `http://127.0.0.1:${port}`,
      origin: accounts.site.origin,
      key: accounts.backupKey,
    }),
    { mode: 0o600, flag: 'wx' },
  );
}

/** Names settings that have no effect, such as a typo or one from a newer version. */
function warnUnreadSettings(env: Record<string, string | undefined>): void {
  const names = unreadSettings(env);
  if (names.length)
    process.stderr.write(
      `OpenStudio ${APP_VERSION} doesn't read ${names.join(', ')}. Check the spelling and the version.\n`,
    );
}

/**
 * Takes the folder lock, saying so when that means waiting to see whether another server is alive.
 * A stop signal ends the wait at once; as a container's first process it would be ignored otherwise.
 * @throws {FolderLockedError} When another process owns the folder.
 * @throws {UsageError} When the folder cannot be used.
 */
async function waitForFolder(folder: string): Promise<FolderLock> {
  // `bun --watch` restarts in place with the same pid and leaves the lock behind. Only this
  // process can have held it, so there is nobody to wait for.
  const restarts = process.execArgv.includes('--watch');
  const stop = () => process.exit(0);
  process.once('SIGINT', stop).once('SIGTERM', stop);
  try {
    return await takeFolderLock(folder, {
      pid: process.pid,
      hostname: hostname(),
      isRunning,
      ...(restarts
        ? { abandonedMs: 0 }
        : {
            onWait: (ms) =>
              process.stderr.write(
                `Checking whether another OpenStudio is using ${folder}. This takes up to ${ms / 1000} seconds.\n`,
              ),
          }),
      onLost: () => stopWithoutFolder(folder),
      onRefreshFailed: (error) => logFailure(error, 'folder lock refresh failed'),
    });
  } catch (error) {
    return folderFailure(folder, error);
  } finally {
    process.off('SIGINT', stop).off('SIGTERM', stop);
  }
}

/** Exits before another write. The lock and the files beside it belong to the server that took them. */
function stopWithoutFolder(folder: string): never {
  process.stderr.write(
    `Another OpenStudio took over ${folder}. Stopping so only one server writes to it.\n`,
  );
  process.exit(1);
}

/** Removes the server's files before an exit that can't wait for a clean close. */
function forceExit(lock: FolderLock, folder: string): never {
  try {
    removeServerFiles(lock, folder);
  } catch (error) {
    logFailure(error, 'server file cleanup failed');
  }
  process.exit(1);
}

/** Builds accounts operations from the server's open resources.
 * The backup factory is invoked when a snapshot is requested.
 */
function operationsDependencies(
  args: LocalArgs,
  {
    folder,
    db,
    store,
    themes,
    publications,
    logger,
    now,
  }: {
    folder: string;
    db: Database | undefined;
    store: FileStore;
    publications: ReturnType<typeof publicationWriter>;
    themes: FileThemeStore | undefined;
    logger: Logger;
    now: () => number;
  },
): OperationsDeps | undefined {
  if (!args.accounts) return undefined;
  const directory = backupDirectory(folder, args.backupDir);
  let backups: Backups | undefined;
  return {
    system: {
      startedAt: Date.now(),
      rssBytes: () => process.memoryUsage().rss,
      diskSpace: readDiskSpace,
    },
    backups: {
      directory,
      take(options) {
        backups ??= createBackups({
          folder,
          directory,
          db: db ?? null,
          store,
          publications,
          themes,
          now,
          version: APP_VERSION,
          logger,
        });
        return backups.take(options);
      },
    },
    backupDirectory: directory,
    docker: process.env.OPENSTUDIO_DOCKER === '1',
  };
}

/** Starts the configured backup schedule, or does nothing without one. */
function scheduleBackups(
  args: LocalArgs,
  operations: OperationsDeps | undefined,
  { now, audit, logger }: { now: () => number; audit?: Audit; logger: Logger },
) {
  const schedule = args.accounts?.backupSchedule;
  if (!schedule || !operations?.backups) return undefined;
  return startBackupSchedule({
    backups: operations.backups,
    everyMs: schedule.hours * HOUR_MS,
    keep: schedule.keep,
    now,
    taken: () => audit?.record({ action: 'backup_taken', actor: null, address: null }),
    setTimeout,
    logger,
  });
}

/** Logs a capacity warning when the folder's disk is at least ninety percent used. */
async function warnDiskSpace(folder: string, logger: Logger): Promise<void> {
  const space = await readDiskSpace(folder);
  if (space && storageWarning(space) === 'low')
    logger.warn(
      { usedFraction: (space.totalBytes - space.freeBytes) / space.totalBytes },
      'disk almost full',
    );
}

/** Opens an existing database for an offline backup.
 * @throws Database errors when opening or configuring the connection fails.
 */
function openBackupDatabase(path: string): Database | null {
  try {
    statSync(path);
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return null;
    throw error;
  }
  const db = new Database(path, { strict: true });
  try {
    db.run('PRAGMA busy_timeout = 5000');
    return db;
  } catch (error) {
    db.close();
    throw error;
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

/** Dispatches process arguments to the selected command.
 * @throws Command or startup errors for run to report.
 */
function runCommand(
  embedded: ReadonlyMap<string, Uint8Array<ArrayBuffer>> | undefined,
  runtime: ServerRuntime,
): Promise<void> {
  const argv = process.argv.slice(2);
  const help = helpPage(argv);
  if (help !== undefined) {
    process.stdout.write(help);
    return Promise.resolve();
  }
  const command = oneShotCommand(argv, runtime);
  return command
    ? command.then((code) => {
        process.exitCode = code;
      })
    : main(embedded, runtime);
}

/** Runs any command but the server itself, returning its exit status, or nothing for `local`. */
function oneShotCommand(argv: string[], runtime: ServerRuntime): Promise<number> | undefined {
  switch (argv[0]) {
    case 'backup':
    case 'restore':
      return runBackupCommand(argv, process.env, {
        ...TERMINAL,
        openDatabase: openBackupDatabase,
        hostname: hostname(),
        pid: process.pid,
        isRunning,
        fetch,
        now: runtime.now,
      });
    case 'init':
      return runInit(argv, { ...TERMINAL, cwd: process.cwd(), path: process.env.PATH });
    case 'mcp': {
      const processes = serverProcesses(runtime);
      return runStdio(
        argv,
        { input: process.stdin, output: process.stdout, log: TERMINAL.stderr },
        {
          cwd: process.cwd(),
          ensureServer: (folder) => ensureServer(folder, processes),
          attach: (server) => attach(server, processes),
          fetch,
          setInterval: runtime.setInterval,
        },
        // The client has gone, so a call still waiting for a server has nobody to answer.
      ).then((status) => process.exit(status));
    }
    case 'stop':
      return runStop(argv, TERMINAL, serverProcesses(runtime));
    case 'local':
      return argv.includes('--ensure')
        ? runEnsure(argv, TERMINAL, serverProcesses(runtime))
        : undefined;
    default:
      return undefined;
  }
}

/** Prints a command's lines on this process's streams. */
const TERMINAL: LineOutput = {
  stdout: (line) => {
    process.stdout.write(`${line}\n`);
  },
  stderr: (line) => {
    process.stderr.write(`${line}\n`);
  },
};

/** The process services for finding, starting and stopping a folder's server. */
function serverProcesses(runtime: ServerRuntime): ServerProcesses {
  return {
    fetch,
    now: runtime.now,
    build: buildId(import.meta.path),
    isRunning,
    stop: (pid) => {
      try {
        process.kill(pid, 'SIGTERM');
      } catch (error) {
        if (!hasCode(error, 'ESRCH')) throw error;
      }
    },
    start: (args, logPath) =>
      startInBackground(
        { executable: process.execPath, script: process.argv[1] ?? '', env: process.env },
        args,
        logPath,
      ),
  };
}

/**
 * Runs the command and reports startup refusals on stderr with exit status 1.
 * @throws Errors from writing process output.
 */
export async function run(
  embedded?: ReadonlyMap<string, Uint8Array<ArrayBuffer>>,
  runtime: ServerRuntime = { now: Date.now, setInterval },
): Promise<void> {
  if (process.argv.length === 3 && ['--version', '-v'].includes(process.argv[2])) {
    process.stdout.write(`${APP_VERSION}\n`);
    return;
  }
  await runCommand(embedded, runtime)
    .catch((error: unknown) => {
      if (
        error instanceof UsageError ||
        error instanceof FolderLockedError ||
        error instanceof NewerDatabaseError
      )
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
