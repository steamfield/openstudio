/** Parses CLI flags and supplied environment settings into validated server configuration. */

import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import type { FirstAdminSettings } from '../accounts/first-admin';
import type { SmtpSettings } from '../accounts/mail-settings';
import type { OidcSettings } from '../accounts/oidc/settings';
import type { BackupScheduleSettings } from '../backup-schedule';
import { LOG_LEVELS, type LogLevel } from '../logging';
import { type PublicSite, PublicUrlError, parsePublicUrl } from '../public-url';
import { backupScheduleSetting } from './backups';
import { firstAdminSettings, sessionHoursSetting } from './first-admin';
import { smtpSettings } from './mail';
import { oidcSettings } from './oidc';
import { type PublishingSettings, publishingSettings } from './publishing';

/** The validated settings for one local command. */
export interface LocalArgs {
  accounts?: {
    secret: string;
    smtp?: SmtpSettings;
    oidc?: OidcSettings;
    publishing?: PublishingSettings;
    /** The longest a session lasts, counted from sign-in. Unset keeps the sliding 30 days. */
    sessionHours?: number;
    firstAdmin?: FirstAdminSettings;
    backupSchedule?: BackupScheduleSettings;
  };
  backupDir?: string;
  folder: string;
  /** `auto` lets the server take the folder's last port, 6170 or any free one. */
  port: number | 'auto';
  open: boolean;
  token: boolean;
  host: string;
  devProxy?: string;
  logLevel?: LogLevel;
  logMcpArgs?: boolean;
  /** Present only when OPENSTUDIO_LOG_STDOUT=1 asks for the process log on stdout. */
  logStdout?: true;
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
    ...logOptions(values, env),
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
  return accountServices(env, site, secret);
}

function accountServices(
  env: Record<string, string | undefined>,
  site: PublicSite,
  secret: string,
) {
  const smtp = smtpSettings(env);
  if (typeof smtp === 'string') throw new UsageError(smtp);
  const oidc = oidcSettings(env, site);
  if (typeof oidc === 'string') throw new UsageError(oidc);
  const publishing = publishingSettings(env, site);
  if (typeof publishing === 'string') throw new UsageError(publishing);
  const sessionHours = sessionHoursSetting(env);
  if (typeof sessionHours === 'string') throw new UsageError(sessionHours);
  const firstAdmin = firstAdminSettings(env, oidc?.only === true);
  if (typeof firstAdmin === 'string') throw new UsageError(firstAdmin);
  const backupSchedule = backupScheduleSetting(env);
  if (typeof backupSchedule === 'string') throw new UsageError(backupSchedule);
  return {
    secret,
    ...(sessionHours ? { sessionHours } : {}),
    ...(firstAdmin ? { firstAdmin } : {}),
    ...(backupSchedule ? { backupSchedule } : {}),
    ...(publishing ? { publishing } : {}),
    ...(smtp ? { smtp } : {}),
    ...(oidc ? { oidc } : {}),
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

function parsePort(text: string): number | 'auto' {
  if (text === 'auto') return text;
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
 * Resolves logging flags, the optional environment level and the stdout switch.
 * @throws {UsageError} When the selected log level is unknown or the switch isn't 1 or 0.
 */
function logOptions(
  values: { 'log-level'?: string; 'log-mcp-args'?: boolean },
  env: Record<string, string | undefined>,
): Pick<LocalArgs, 'logLevel' | 'logMcpArgs' | 'logStdout'> {
  const level = values['log-level'] ?? (env.OPENSTUDIO_LOG_LEVEL || undefined);
  if (level !== undefined && !isLogLevel(level))
    throw new UsageError(`Choose --log-level ${LOG_LEVELS.join('|')}. ${USAGE_HINT}`);
  const stdout = env.OPENSTUDIO_LOG_STDOUT || '0';
  if (stdout !== '0' && stdout !== '1')
    throw new UsageError('Set OPENSTUDIO_LOG_STDOUT to 1 or 0.');
  return {
    ...(isLogLevel(level) ? { logLevel: level } : {}),
    ...(values['log-mcp-args'] ? { logMcpArgs: true } : {}),
    ...(stdout === '1' ? { logStdout: true } : {}),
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

/**
 * Chooses the editor origin used in every MCP chart link.
 * @param args - With `port` set to the port the server bound, since `auto` isn't an address.
 */
export function mcpOrigin(args: Pick<LocalArgs, 'publicUrl' | 'port'>): string {
  return args.publicUrl?.origin ?? `http://127.0.0.1:${args.port}`;
}
