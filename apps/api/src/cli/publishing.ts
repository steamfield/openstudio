/** Validate optional demo and bucket settings before opening the server database. */
import type { PublicSite } from '../public-url';
import { defaultLimits } from '../publish/quota';
import type { BucketSettings } from '../publish/s3';

type Environment = Record<string, string | undefined>;
export interface PublishingSettings {
  limits: typeof defaultLimits;
  bucket?: BucketSettings & { base: string };
  purge?: { zoneId: string; token: string };
  editorPath?: '/app/';
  originSecret?: string;
  reportUrl?: string;
}

/** Folder names S3, URLs and signatures all write the same way. None starts with a dot. */
const PREFIX = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;
const MAX_PREFIX_LENGTH = 200;

function originUrl(value: string) {
  const url = URL.parse(value);
  if (!url || url.username || url.password || url.pathname !== '/' || /[?#\\\s]/.test(value))
    return null;
  return url;
}

/** The readers' address, which may be a folder on a shared host, always ending in a slash. */
function readerUrl(value: string) {
  const url = URL.parse(value.endsWith('/') ? value : `${value}/`);
  if (!url || url.username || url.password || /[?#\\\s]/.test(value)) return null;
  const folder = url.pathname.slice(1, -1);
  return folder === '' || PREFIX.test(folder) ? url : null;
}

const BUCKET_VARIABLES = [
  'OPENSTUDIO_R2_ACCOUNT_ID',
  'OPENSTUDIO_S3_AUTH',
  'OPENSTUDIO_S3_ENDPOINT',
  'OPENSTUDIO_S3_REGION',
  'OPENSTUDIO_S3_BUCKET',
  'OPENSTUDIO_S3_PREFIX',
  'OPENSTUDIO_S3_ACCESS_KEY_ID',
  'OPENSTUDIO_S3_SECRET_ACCESS_KEY',
  'OPENSTUDIO_PUBLISH_URL',
];

/** The bucket to publish to, undefined to publish on disk, or the sentence that refuses the settings. */
function bucketSettings(env: Environment, site: PublicSite): PublishingSettings['bucket'] | string {
  if (!BUCKET_VARIABLES.some((name) => env[name])) return undefined;
  const credentials = bucketCredentials(env);
  if (typeof credentials === 'object' && 'refusal' in credentials) return credentials.refusal;
  const endpoint = bucketEndpoint(env);
  const bucket = env.OPENSTUDIO_S3_BUCKET;
  const base = env.OPENSTUDIO_PUBLISH_URL;
  if (credentials === 'aws' && !env.OPENSTUDIO_S3_REGION) return ROLE_NEEDS;
  if (!endpoint || !bucket || !credentials || !base)
    return credentials === 'aws'
      ? ROLE_NEEDS
      : 'Set the S3 endpoint or R2 account ID, bucket, access key ID, secret access key and publication URL together.';
  const malformed = bucketRefusal(env);
  if (malformed) return malformed;
  const urls = bucketOrigins(endpoint, base, site);
  if (typeof urls === 'string') return urls;
  const { api, reader } = urls;
  return {
    endpoint: api.origin,
    region:
      env.OPENSTUDIO_S3_REGION ||
      (api.hostname.endsWith('.r2.cloudflarestorage.com') ? 'auto' : 'us-east-1'),
    bucket,
    ...(env.OPENSTUDIO_S3_PREFIX ? { prefix: env.OPENSTUDIO_S3_PREFIX } : {}),
    credentials,
    base: reader.href,
  };
}

const ROLE_NEEDS =
  'Set OPENSTUDIO_S3_REGION, OPENSTUDIO_S3_BUCKET and OPENSTUDIO_PUBLISH_URL with OPENSTUDIO_S3_AUTH=aws.';

/** The sentence for a malformed account, bucket name, region or prefix, or undefined when all are usable. */
function bucketRefusal(env: Environment): string | undefined {
  const account = env.OPENSTUDIO_R2_ACCOUNT_ID;
  if (account && (env.OPENSTUDIO_S3_ENDPOINT || !/^[a-f0-9]{32}$/.test(account)))
    return 'Use a 32-character R2 account ID or an S3 endpoint, never both.';
  const region = env.OPENSTUDIO_S3_REGION;
  const prefix = env.OPENSTUDIO_S3_PREFIX;
  if (
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env.OPENSTUDIO_S3_BUCKET ?? '') ||
    (region && !/^[a-z0-9-]+$/.test(region))
  )
    return 'Invalid S3 bucket name or region.';
  if (prefix && (prefix.length > MAX_PREFIX_LENGTH || !PREFIX.test(prefix)))
    return 'Set OPENSTUDIO_S3_PREFIX to a folder path like team/charts, with no slash at either end.';
  return undefined;
}

/** The configured endpoint, or the one an R2 account or an AWS region implies. */
function bucketEndpoint(env: Environment): string | undefined {
  const region = env.OPENSTUDIO_S3_REGION;
  if (env.OPENSTUDIO_R2_ACCOUNT_ID)
    return `https://${env.OPENSTUDIO_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  if (env.OPENSTUDIO_S3_ENDPOINT) return env.OPENSTUDIO_S3_ENDPOINT;
  return env.OPENSTUDIO_S3_AUTH === 'aws' && region
    ? `https://s3.${region}.amazonaws.com`
    : undefined;
}

/** The key pair or `aws`, undefined when the pair is incomplete, or the sentence that refuses the settings. */
function bucketCredentials(
  env: Environment,
): BucketSettings['credentials'] | { refusal: string } | undefined {
  const accessKeyId = env.OPENSTUDIO_S3_ACCESS_KEY_ID;
  const secretAccessKey = env.OPENSTUDIO_S3_SECRET_ACCESS_KEY;
  const auth = env.OPENSTUDIO_S3_AUTH || 'keys';
  if (auth !== 'keys' && auth !== 'aws')
    return { refusal: 'Set OPENSTUDIO_S3_AUTH to keys or aws.' };
  if (auth === 'keys')
    return accessKeyId?.trim() && secretAccessKey?.trim()
      ? { accessKeyId, secretAccessKey }
      : undefined;
  if (accessKeyId || secretAccessKey)
    return {
      refusal:
        'Unset OPENSTUDIO_S3_ACCESS_KEY_ID and OPENSTUDIO_S3_SECRET_ACCESS_KEY to use OPENSTUDIO_S3_AUTH=aws.',
    };
  if (env.OPENSTUDIO_R2_ACCOUNT_ID)
    return { refusal: 'OPENSTUDIO_S3_AUTH=aws works with Amazon S3. Use access keys for R2.' };
  return 'aws';
}

function cap(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) return 0;
  return Number(value);
}

/** Omitted options keep the ordinary disk setup and private editor unchanged. */
export function publishingSettings(
  env: Environment,
  site: PublicSite,
): PublishingSettings | string | undefined {
  const bucket = bucketSettings(env, site);
  if (typeof bucket === 'string') return bucket;
  const purge = purgeSettings(env);
  if (typeof purge === 'string') return purge;
  const editorPath = env.OPENSTUDIO_EDITOR_PATH;
  const originSecret = env.OPENSTUDIO_ORIGIN_SECRET;
  if (editorPath && editorPath !== '/app/') return 'OPENSTUDIO_EDITOR_PATH must be /app/ or unset.';
  if (originSecret && !/^[A-Za-z0-9._~+/-]{32,}$/.test(originSecret))
    return 'Use at least 32 random URL-safe characters for OPENSTUDIO_ORIGIN_SECRET.';
  const daily = env.OPENSTUDIO_PUBLISH_DAILY;
  const bytes = env.OPENSTUDIO_PUBLISH_BYTES;
  const writes = env.OPENSTUDIO_PUBLISH_WRITES;
  const limits = {
    daily: cap(daily, defaultLimits.daily),
    bytes: cap(bytes, defaultLimits.bytes),
    writes: cap(writes, defaultLimits.writes),
  };
  if (!limits.daily || !limits.bytes || !limits.writes)
    return 'Publishing limits must be positive whole numbers.';
  if (!bucket && !purge && !editorPath && !originSecret && !daily && !bytes && !writes)
    return undefined;
  return {
    ...(bucket ? { bucket } : {}),
    ...(purge ? { purge } : {}),
    limits,
    ...(originSecret ? { originSecret } : {}),
    ...(editorPath
      ? {
          editorPath: '/app/' as const,
          reportUrl: `${site.origin}/docs/self-hosting/docker/#report-a-chart`,
        }
      : {}),
  };
}

function bucketOrigins(endpoint: string, base: string, site: PublicSite) {
  const api = originUrl(endpoint);
  if (
    !api ||
    (api.protocol !== 'https:' &&
      !(api.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(api.hostname)))
  )
    return 'Set OPENSTUDIO_S3_ENDPOINT to an HTTPS origin.';
  const reader = readerUrl(base);
  if (
    reader?.protocol !== 'https:' ||
    reader.hostname === new URL(site.origin).hostname ||
    reader.hostname === api.hostname
  )
    return 'Set OPENSTUDIO_PUBLISH_URL to a separate HTTPS reader address.';
  return { api, reader };
}

function purgeSettings(env: Environment) {
  const token = env.OPENSTUDIO_CF_PURGE_TOKEN;
  const zoneId = env.OPENSTUDIO_CF_ZONE_ID;
  if ((token || zoneId) && (!token?.trim() || !zoneId || !/^[0-9a-f]{32}$/.test(zoneId)))
    return 'Set OPENSTUDIO_CF_PURGE_TOKEN and OPENSTUDIO_CF_ZONE_ID together for cache purge.';
  return token && zoneId ? { token, zoneId } : undefined;
}
