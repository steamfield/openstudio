/** Reads secret settings from mounted files and finds settings this version doesn't read. */

import { STARTED_BY_SETTING } from '../background/program';
import { UsageError } from './args';

type Environment = Record<string, string | undefined>;

/** Secret settings that also accept a `_FILE` path. */
export const SECRET_SETTINGS: readonly string[] = [
  'OPENSTUDIO_SECRET',
  'OPENSTUDIO_TOKEN',
  'OPENSTUDIO_OIDC_CLIENT_SECRET',
  'OPENSTUDIO_SMTP_PASSWORD',
  'OPENSTUDIO_ORIGIN_SECRET',
  'OPENSTUDIO_S3_ACCESS_KEY_ID',
  'OPENSTUDIO_S3_SECRET_ACCESS_KEY',
  'OPENSTUDIO_CF_PURGE_TOKEN',
  'OPENSTUDIO_ADMIN_PASSWORD',
];

/**
 * Every setting the server reads. The configuration reference documents the same names, except
 * the one commands set on servers they start.
 */
const KNOWN_SETTINGS: ReadonlySet<string> = new Set([
  ...SECRET_SETTINGS,
  STARTED_BY_SETTING,
  'OPENSTUDIO_ACCOUNTS',
  'OPENSTUDIO_ADMIN_EMAIL',
  'OPENSTUDIO_ASSETS',
  'OPENSTUDIO_BACKUP_DIR',
  'OPENSTUDIO_BACKUP_HOURS',
  'OPENSTUDIO_BACKUP_KEEP',
  'OPENSTUDIO_CF_ZONE_ID',
  'OPENSTUDIO_DOCKER',
  'OPENSTUDIO_EDITOR_PATH',
  'OPENSTUDIO_FOLDER_LABEL',
  'OPENSTUDIO_LOG_LEVEL',
  'OPENSTUDIO_LOG_STDOUT',
  'OPENSTUDIO_OIDC_ALLOWED_DOMAINS',
  'OPENSTUDIO_OIDC_CLIENT_ID',
  'OPENSTUDIO_OIDC_ISSUER',
  'OPENSTUDIO_OIDC_ONLY',
  'OPENSTUDIO_OIDC_TRUST_EMAIL',
  'OPENSTUDIO_PUBLIC_URL',
  'OPENSTUDIO_PUBLISH_BYTES',
  'OPENSTUDIO_PUBLISH_DAILY',
  'OPENSTUDIO_PUBLISH_URL',
  'OPENSTUDIO_PUBLISH_WRITES',
  'OPENSTUDIO_R2_ACCOUNT_ID',
  'OPENSTUDIO_S3_AUTH',
  'OPENSTUDIO_S3_BUCKET',
  'OPENSTUDIO_S3_ENDPOINT',
  'OPENSTUDIO_S3_PREFIX',
  'OPENSTUDIO_S3_REGION',
  'OPENSTUDIO_SESSION_HOURS',
  'OPENSTUDIO_SMTP_FROM',
  'OPENSTUDIO_SMTP_HOST',
  'OPENSTUDIO_SMTP_PORT',
  'OPENSTUDIO_SMTP_USER',
  'OPENSTUDIO_TRUST_PROXY',
  'OPENSTUDIO_WORKSPACE',
]);

/**
 * Returns the environment with each secret's `_FILE` path replaced by the file's text.
 * An empty variable counts as unset, in either form.
 * @throws {UsageError} When both forms are set, or the file is unreadable or empty.
 */
export function withSecretFiles(env: Environment, readFile: (path: string) => string): Environment {
  const resolved = { ...env };
  for (const setting of SECRET_SETTINGS) {
    const fileSetting = `${setting}_FILE`;
    const path = env[fileSetting];
    delete resolved[fileSetting];
    if (!path) continue;
    if (env[setting]) throw new UsageError(`Set ${setting} or ${fileSetting}, not both.`);
    resolved[setting] = secretText(fileSetting, path, readFile);
  }
  return resolved;
}

/**
 * Reads one secret without the line ending most editors and `echo` add.
 * Other whitespace stays, so the setting's own check can refuse it.
 * @throws {UsageError} When the file is unreadable or empty.
 */
function secretText(fileSetting: string, path: string, readFile: (path: string) => string): string {
  let text: string;
  try {
    text = readFile(path);
  } catch (error) {
    throw new UsageError(`Could not read ${fileSetting} at ${path}.`, { cause: error });
  }
  const secret = text.replace(/\r?\n$/, '');
  if (secret === '') throw new UsageError(`${fileSetting} at ${path} is empty.`);
  return secret;
}

/**
 * Variables Kubernetes adds to every pod for a Service named `openstudio`, which nobody set.
 * `OPENSTUDIO_PORT` is also a compose setting, so only the address form of it counts.
 */
function fromServiceLink(name: string, value: string): boolean {
  return (
    /^OPENSTUDIO_(SERVICE_(HOST|PORT)(_|$)|PORT_\d+_(TCP|UDP|SCTP)(_|$))/.test(name) ||
    (name === 'OPENSTUDIO_PORT' && /^(tcp|udp|sctp):\/\//.test(value))
  );
}

/**
 * Sorted names of the non-empty `OPENSTUDIO_` variables this version doesn't read.
 * @param env - The environment from `withSecretFiles`, which has taken out the `_FILE` names it read.
 */
export function unreadSettings(env: Environment): string[] {
  return Object.keys(env)
    .filter((name) => {
      const value = env[name];
      return (
        name.startsWith('OPENSTUDIO_') &&
        value &&
        !KNOWN_SETTINGS.has(name) &&
        !fromServiceLink(name, value)
      );
    })
    .toSorted();
}
