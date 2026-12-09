/** Local-mode command, filesystem setup and process lifecycle. */

import { Database } from 'bun:sqlite';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { constants, existsSync, rmSync, statSync } from 'node:fs';
import { access, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { createModelClient } from '@openstudio/assistant/providers';
import { newProject, serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { StoreFullError } from '@openstudio/library/errors';
import { type DestinationStream, multistream } from 'pino';
import { createAuth } from './accounts/auth';
import { createBackoff } from './accounts/backoff';
import type { AccountsDeps } from './accounts/deps';
import { createSessions } from './accounts/sessions';
import { ensureSetupCode, setupCodeFile } from './accounts/setup';
import { listMembers } from './accounts/users';
import { defaultThemeId, setDefaultThemeId } from './accounts/workspace-settings';
import { type AppOptions, createApp, type OperationsDeps } from './app';
import type { AssetSource } from './assets';
import { createKeyring } from './assistant-proxy/keyring';
import { type Attribution, createAttribution } from './attribution/attribution';
import { type Backups, createBackups } from './backup';
import { runBackupCommand } from './backup-command';
import { backupDirectory, backupKeyPath } from './backup-format';
import { migrate, NewerDatabaseError } from './db/migrate';
import { MIGRATIONS } from './db/migrations';
import { createFileStore, type FileStore } from './file-store/file-store';
import { type FolderLock, FolderLockedError, takeFolderLock } from './file-store/folder-lock';
import { watchCharts } from './file-store/watch';
import { FONT_FACES } from './fonts';
import { openLogFiles } from './log-files';
import { createLogger, LOG_LEVELS, type Logger, type LogLevel } from './logging';
import { createRenderDeps } from './mcp/render';
import { type PublicSite, PublicUrlError, parsePublicUrl, type Site } from './public-url';
import { startServer } from './server';
import { readDiskSpace, storageWarning } from './system';
import { createFileThemeStore, type FileThemeStore } from './theme-store/file-theme-store';
import { readOrCreateToken } from './token';

/** Purges expired charts through the daily accounts attribution path.
 * @throws Store and database errors when purge or collection fails.
 */
export function purgeExpiredCharts(
  store: FileStore,
  before: number,
  attribution?: Attribution,
): Promise<number> {
  return attribution ? attribution.purge(store, before) : store.purge(before);
}

/** The validated settings for one local command. */
export interface LocalArgs {
  accounts?: { secret: string };
  backupDir?: string;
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

/** An invalid command or configuration with a corrective startup sentence. */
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
  const folder = resolve(positionals[0] ?? join(env.HOME || homedir(), 'OpenStudio'));
  const backupDir = env.OPENSTUDIO_BACKUP_DIR || undefined;
  validateBackupDirectory(folder, backupDir);
  return {
    folder,
    backupDir,
    port,
    open: !values['no-open'],
    token:
      !publicSettings.accounts &&
      !!(values.token || publicSettings.publicUrl || publicSettings.tokenValue),
    host,
    ...publicSettings,
    ...logOptions(values, env.OPENSTUDIO_LOG_LEVEL),
    ...(devProxy === undefined ? {} : { devProxy }),
  };
}

/** Validates an optional backup destination before opening the folder.
 * @throws {UsageError} When the destination is relative or under chart or private state roots.
 */
function validateBackupDirectory(folder: string, directory: string | undefined): void {
  if (directory === undefined) return;
  if (!isAbsolute(directory))
    throw new UsageError('Set OPENSTUDIO_BACKUP_DIR to an absolute path.');
  for (const root of ['charts', '.openstudio']) {
    const child = relative(join(folder, root), directory);
    if (child === '' || (child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child)))
      throw new UsageError(
        'Choose an OPENSTUDIO_BACKUP_DIR outside the charts and .openstudio folders.',
      );
  }
}

/**
 * Resolves optional public settings, with flags taking precedence over the environment.
 * @throws {UsageError} When a public URL, token or proxy setting is invalid.
 */
function publicOptions(
  values: { 'public-url'?: string; 'trust-proxy'?: boolean; token?: boolean },
  env: Record<string, string | undefined>,
): Pick<LocalArgs, 'publicUrl' | 'trustProxy' | 'tokenValue' | 'accounts'> {
  const url = values['public-url'] ?? (env.OPENSTUDIO_PUBLIC_URL || undefined);
  const accounts = accountsOptions(values, env, url);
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
    ...(accounts === undefined ? {} : { accounts }),
    ...(url === undefined ? {} : { publicUrl: publicUrlSetting(url) }),
    ...(proxy === '1' ? { trustProxy: true } : {}),
    ...(tokenValue === undefined ? {} : { tokenValue }),
  };
}

/**
 * Validates accounts settings before any folder or token is opened.
 * @throws {UsageError} When accounts mode cannot run with these settings.
 */
function accountsOptions(
  values: { token?: boolean },
  env: Record<string, string | undefined>,
  url: string | undefined,
): LocalArgs['accounts'] {
  const mode = env.OPENSTUDIO_ACCOUNTS || '0';
  if (mode !== '0' && mode !== '1') throw new UsageError('Set OPENSTUDIO_ACCOUNTS to 1 or 0.');
  if (mode === '0') return undefined;
  if (url === undefined)
    throw new UsageError('Accounts mode needs --public-url (OPENSTUDIO_PUBLIC_URL).');
  const secret = env.OPENSTUDIO_SECRET;
  if (secret === undefined || secret.length < 32 || /\s/u.test(secret))
    throw new UsageError('Accounts mode needs OPENSTUDIO_SECRET with at least 32 characters.');
  if (env.OPENSTUDIO_TOKEN || values.token)
    throw new UsageError("Accounts mode doesn't use OPENSTUDIO_TOKEN. Unset it.");
  const site = publicUrlSetting(url);
  if (!site.secure && !['127.0.0.1', 'localhost'].includes(new URL(site.origin).hostname))
    throw new UsageError(
      'Accounts mode needs an https:// public URL, or http://127.0.0.1 or http://localhost to try it on one machine.',
    );
  return { secret };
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
  accounts?: { setupCode: string | null; members: number; admins: number };
}): string[] {
  if (args.accounts && args.site) return accountsStartLines(args, args.site, args.accounts);
  if (args.site) return publicStartLines(args, args.site);
  return localStartLines(args);
}

/** Builds local startup lines for the selected token source and container settings. */
function localStartLines(args: Parameters<typeof startLines>[0]): string[] {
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

/** Builds accounts startup lines with setup instructions or the member summary. */
function accountsStartLines(
  args: Parameters<typeof startLines>[0],
  site: Site,
  accounts: NonNullable<Parameters<typeof startLines>[0]['accounts']>,
): string[] {
  const code = accounts.setupCode;
  return [
    `OpenStudio ${args.version}, accounts mode`,
    `Charts   ${join(args.folderLabel ?? args.folder, 'charts')} (${args.charts} ${args.charts === 1 ? 'chart' : 'charts'})`,
    `Editor   ${site.origin}/`,
    ...(code === null
      ? [`Members  ${accounts.members} (${accounts.admins} admins)`]
      : [
          `Set up   ${site.origin}/setup with code ${code.match(/.{1,8}/g)?.join('-')}`,
          'The code is also in .openstudio/setup-code.',
        ]),
    `MCP      ${site.origin}/mcp`,
    'Each member creates an agent token from the account menu.',
    `Logs     ${join(args.docker ? (args.folderLabel ?? args.folder) : args.folder, '.openstudio/logs')}`,
    ...(site.secure && !site.trustProxy
      ? [
          "The sign-in cookie needs HTTPS. Put a TLS proxy in front, such as the compose file's proxy profile, and set OPENSTUDIO_TRUST_PROXY=1.",
        ]
      : []),
    'Press Ctrl+C to stop.',
  ];
}

/** Builds an editor address, optionally carrying the folder token for sign-in. */
function editorUrl(port: number, token?: string, site?: Site): string {
  return `${site?.origin ?? `http://127.0.0.1:${port}`}/${token === undefined ? '' : `?token=${encodeURIComponent(token)}`}`;
}

/**
 * Adds a corrective startup sentence for folder permission and capacity failures.
 * @throws {UsageError} When the folder cannot be read or written.
 * @throws The original error for other failures.
 */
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

/** Removes environment overrides that can re-enable Better Auth telemetry. */
function clearAuthTelemetry(env: Record<string, string | undefined>): void {
  delete env.BETTER_AUTH_TELEMETRY;
  delete env.BETTER_AUTH_TELEMETRY_ENDPOINT;
}

/**
 * Opens and migrates the accounts database when accounts mode is enabled.
 * @throws {NewerDatabaseError} When a newer install wrote the database.
 * @throws Database or filesystem errors when the database cannot be opened or migrated.
 */
function openAccountsDatabase(
  folder: string,
  accounts: LocalArgs['accounts'],
): Database | undefined {
  if (!accounts) return undefined;
  const db = new Database(join(folder, '.openstudio/server.db'), { create: true, strict: true });
  try {
    db.run('PRAGMA journal_mode = WAL');
    db.run('PRAGMA foreign_keys = ON');
    db.run('PRAGMA busy_timeout = 5000');
    migrate(db, MIGRATIONS);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** Builds accounts services using the runtime password hasher and one shared database.
 * @throws Authentication or filesystem errors when services or page fonts cannot load.
 */
async function accountsDependencies(
  db: Database,
  site: Site,
  secret: string,
  folder: string,
): Promise<AccountsDeps> {
  clearAuthTelemetry(process.env);
  const auth = createAuth({
    database: db,
    secret,
    origin: site.origin,
    secure: site.secure,
    passwords: {
      hash: (password) => Bun.password.hash(password, { algorithm: 'argon2id' }),
      verify: (password, hash) => Bun.password.verify(password, hash),
    },
  });
  const backoff = createBackoff(Date.now);
  return {
    db,
    auth,
    backoff,
    site,
    pageFonts: new Map(
      await Promise.all(
        FONT_FACES.filter((face) =>
          [
            'SchibstedGrotesk-Variable.woff2',
            'Newsreader-Variable.woff2',
            'IBMPlexMono-Regular.woff2',
          ].includes(face.file),
        ).map(
          async (face) =>
            [face.file, await readFile(resolve(import.meta.dirname, face.path))] as const,
        ),
      ),
    ),
    assistant: {
      keyring: createKeyring(secret),
      connect: (provider, key) => createModelClient(provider, { key }),
    },
    sessions: createSessions({ auth, db, backoff, secret, now: Date.now }),
    setupFile: setupCodeFile(folder),
    clock: { now: Date.now, randomBytes: (length) => new Uint8Array(randomBytes(length)) },
  };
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

/** Reads setup state and registers both displayed forms of the code for log redaction.
 * @throws Database and filesystem errors when setup state cannot be read or saved.
 */
async function accountsStartState(accounts: AccountsDeps, secrets: string[]) {
  const setupCode = await ensureSetupCode(accounts.db, accounts.setupFile, () =>
    randomBytes(16).toString('hex'),
  );
  if (setupCode) secrets.push(setupCode, setupCode.match(/.{1,8}/g)?.join('-') ?? setupCode);
  const members = listMembers(accounts.db);
  return {
    setupCode,
    members: members.length,
    admins: members.filter((member) => member.role === 'admin').length,
  };
}

/** Chooses the editor origin used in every MCP chart link. */
export function mcpOrigin(args: LocalArgs): string {
  return args.publicUrl?.origin ?? `http://127.0.0.1:${args.port}`;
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

    db = openAccountsDatabase(folder, args.accounts);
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
      accounts = await accountsDependencies(db, site, args.accounts.secret, folder);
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
