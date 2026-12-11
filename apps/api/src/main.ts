/** Local-mode command, filesystem setup and process lifecycle. */

import { Database } from 'bun:sqlite';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { constants, existsSync, rmSync, statSync } from 'node:fs';
import { access, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { newProject, serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { type DestinationStream, multistream } from 'pino';
import {
  accountsDependencies,
  accountsStartState,
  openAccountsDatabase,
} from './accounts/bootstrap';
import type { AccountsDeps } from './accounts/deps';
import { defaultThemeId, setDefaultThemeId } from './accounts/workspace-settings';
import { type AppOptions, createApp, type OperationsDeps } from './app';
import type { AssetSource } from './assets';
import { createAttribution } from './attribution/attribution';
import { type Backups, createBackups } from './backup';
import { runBackupCommand } from './backup-command';
import { backupDirectory, backupKeyPath } from './backup-format';
import { type LocalArgs, mcpOrigin, parseLocalArgs, UsageError } from './cli/args';
import { editorUrl, startLines } from './cli/banner';
import { folderFailure } from './cli/folder-failure';
import { NewerDatabaseError } from './db/migrate';
import { createFileStore, type FileStore } from './file-store/file-store';
import { type FolderLock, FolderLockedError, takeFolderLock } from './file-store/folder-lock';
import { watchCharts } from './file-store/watch';
import { FONT_FACES } from './fonts';
import { openLogFiles } from './log-files';
import { createLogger, type Logger } from './logging';
import { createRenderDeps } from './mcp/render';
import type { Site } from './public-url';
import { purgeExpiredCharts } from './retention';
import { startServer } from './server';
import { readDiskSpace, storageWarning } from './system';
import { createFileThemeStore, type FileThemeStore } from './theme-store/file-theme-store';
import { readOrCreateToken } from './token';

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_MS = 30 * DAY_MS;

/** Opens the folder store with recorded creation times for index recovery.
 * @throws Filesystem and database errors when the store cannot be opened.
 */
function openLocalStore(folder: string, logger: Logger, db?: Database): Promise<FileStore> {
  return createFileStore(folder, {
    logger,
    now: Date.now,
    createdAtFor: db ? createAttribution(db, { logger }).createdAtFor : undefined,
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
 * Returns no shared token in accounts mode, OPENSTUDIO_TOKEN when set, or the folder's token.
 * @throws {UsageError} When the folder token cannot be read or created.
 */
async function localToken(args: LocalArgs, folder: string): Promise<string> {
  if (args.accounts) return '';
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
  server: {
    folder: string;
    charts: number;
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

/** Redacts credentials from every process log sink, including structured string values. */
function processLogger(logs: Awaited<ReturnType<typeof openLogFiles>>, secrets: string[]): Logger {
  const redact = (stream: DestinationStream): DestinationStream => ({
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
  return createLogger('trace', destination);
}

/** Loads MCP render dependencies when the selected server mode permits agent access.
 * @throws Filesystem errors when the rendering fonts cannot be read.
 */
async function localMcp(args: LocalArgs): Promise<AppOptions['mcp']> {
  if (process.env.OPENSTUDIO_DOCKER === '1' && !args.token && !args.accounts) return undefined;
  return {
    now: Date.now,
    newId: randomUUID,
    origin: mcpOrigin(args),
    render: createRenderDeps(
      await Promise.all(
        FONT_FACES.map(async (face) => ({
          ...face,
          data: await readFile(resolve(import.meta.dirname, face.path)),
        })),
      ),
    ),
    logArgs: args.logMcpArgs,
  };
}

/** Starts the selected server mode and closes its resources on startup failure or shutdown.
 * @throws {UsageError} When configuration, assets, folder access or the listening port is invalid.
 * @throws {FolderLockedError} When another process owns the folder.
 * @throws {NewerDatabaseError} When a newer install wrote the accounts database.
 * @throws Database, filesystem and server errors when startup cannot complete.
 */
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
  let db: Database | undefined;
  let themes: FileThemeStore | undefined;
  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  const events = new AbortController();
  try {
    await rm(backupKeyPath(args.folder), { force: true });
    const folder = await realpath(args.folder);
    logs = await openLogFiles(folder, { level: args.logLevel ?? 'info', now: Date.now });
    const secrets: string[] = args.accounts ? [args.accounts.secret] : [];
    const logger = processLogger(logs, secrets);
    failureLogs = logs;
    failureLogger = logger;

    db = openAccountsDatabase(folder, args.accounts, Database);
    store = await openLocalStore(folder, logger, db).catch((error: unknown) =>
      folderFailure(args.folder, error),
    );
    await store.purge(Date.now() - RETENTION_MS);
    await warnDiskSpace(folder, logger);
    const token = await localToken(args, folder);
    if (token) secrets.push(token);
    const site = args.publicUrl
      ? { ...args.publicUrl, trustProxy: args.trustProxy === true }
      : undefined;
    let accounts: AccountsDeps | undefined;
    let accountStart: Parameters<typeof startLines>[0]['accounts'];
    if (args.accounts && site && db) {
      createAttribution(db, { logger }).prune(
        new Set((await store.list({ includeDeleted: true })).map(({ id }) => id)),
      );
      accounts = await accountsDependencies({
        db,
        site,
        secret: args.accounts.secret,
        folder,
        passwords: {
          hash: (password) => Bun.password.hash(password, { algorithm: 'argon2id' }),
          verify: (password, hash) => Bun.password.verify(password, hash),
        },
        env: process.env,
        fontDirectory: import.meta.dirname,
      });
      accounts.backupKey = randomBytes(32).toString('hex');
      secrets.push(accounts.backupKey);
      accountStart = await accountsStartState(accounts, secrets);
      const accountsDb = db;
      themes = await createFileThemeStore(folder, {
        now: Date.now,
        defaults: {
          get: () => defaultThemeId(accountsDb),
          set: (id) => setDefaultThemeId(accountsDb, id),
        },
        logger,
      }).catch((error: unknown) => folderFailure(args.folder, error));
    }
    const assets: AppOptions['assets'] =
      args.devProxy === undefined ? localAssets(embedded) : { devProxy: args.devProxy };
    if ('dir' in assets) await checkAssets(assets.dir);
    const app = createApp({
      mode: accounts ? 'accounts' : 'local',
      accounts,
      themes,
      operations: operationsDependencies(args, { folder, db, store, themes, logger }),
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
      mcp: await localMcp(args),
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
    try {
      server = await startServer(app, args.port, args.host);
    } catch (error) {
      if (!hasCode(error, 'EADDRINUSE')) throw error;
      throw new UsageError(`Port ${args.port} is in use. Stop the other program or pass --port.`, {
        cause: error,
      });
    }
    const activeServer = server;
    const activeThemes = themes;
    await writeBackupKey(accounts, args.folder, server.port);
    const dailyPurge = setInterval(() => {
      purgeExpiredCharts(
        activeStore,
        Date.now() - RETENTION_MS,
        accounts ? createAttribution(accounts.db, { logger }) : undefined,
      ).catch((error: unknown) => logFailure(error, 'purge failed'));
      activeThemes?.sweep().catch((error: unknown) => logFailure(error, 'theme sweep failed'));
      void warnDiskSpace(folder, logger);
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
          forceExit(args.folder);
        }, 5_000);
        deadline.unref();
        activeServer
          .close()
          .then(() => activeThemes?.close())
          .finally(() => db?.close())
          .then(() => activeStore.close())
          .finally(() => releaseFolder(lock, args.folder))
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
    announceStart(args, { folder, charts, port: server.port, token, site, accounts: accountStart });
  } catch (error) {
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

/** Removes lifetime credentials before releasing the folder lock.
 * @throws Filesystem errors when credentials or the lock cannot be removed.
 */
async function releaseFolder(lock: FolderLock, folder: string): Promise<void> {
  try {
    await rm(backupKeyPath(folder), { force: true });
  } finally {
    await lock.release();
  }
}

/** Removes lifetime credentials before a forced shutdown exits. */
function forceExit(folder: string): never {
  try {
    rmSync(backupKeyPath(folder), { force: true });
  } catch (error) {
    logFailure(error, 'backup key cleanup failed');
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
    logger,
  }: {
    folder: string;
    db: Database | undefined;
    store: FileStore;
    themes: FileThemeStore | undefined;
    logger: Logger;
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
      take() {
        backups ??= createBackups({
          folder,
          directory,
          db: db ?? null,
          store,
          themes,
          now: Date.now,
          version: APP_VERSION,
          logger,
        });
        return backups.take();
      },
    },
    backupDirectory: directory,
    docker: process.env.OPENSTUDIO_DOCKER === '1',
  };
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

/** Dispatches process arguments to the selected command.
 * @throws Command or startup errors for run to report.
 */
function runCommand(embedded?: ReadonlyMap<string, Uint8Array<ArrayBuffer>>): Promise<void> {
  const argv = process.argv.slice(2);
  return argv[0] === 'backup' || argv[0] === 'restore'
    ? runBackupCommand(argv, process.env, {
        stdout: (line) => {
          process.stdout.write(`${line}\n`);
        },
        stderr: (line) => {
          process.stderr.write(`${line}\n`);
        },
        openDatabase: openBackupDatabase,
        hostname: hostname(),
        pid: process.pid,
        isRunning,
        fetch,
        now: Date.now,
      }).then((code) => {
        process.exitCode = code;
      })
    : main(embedded);
}

/**
 * Runs the command and reports startup refusals on stderr with exit status 1.
 * @throws Errors from writing process output.
 */
export async function run(embedded?: ReadonlyMap<string, Uint8Array<ArrayBuffer>>): Promise<void> {
  if (process.argv.length === 3 && ['--version', '-v'].includes(process.argv[2])) {
    process.stdout.write(`${APP_VERSION}\n`);
    return;
  }
  await runCommand(embedded)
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
