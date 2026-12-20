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

function originUrl(value: string) {
  const url = URL.parse(value);
  if (!url || url.username || url.password || url.pathname !== '/' || /[?#\\\s]/.test(value))
    return null;
  return url;
}

function bucketSettings(env: Environment, site: PublicSite): PublishingSettings['bucket'] | string {
  const account = env.OPENSTUDIO_R2_ACCOUNT_ID;
  if (account && (env.OPENSTUDIO_S3_ENDPOINT || !/^[a-f0-9]{32}$/.test(account)))
    return 'Use a 32-character R2 account ID or an S3 endpoint, never both.';
  const endpoint = account
    ? `https://${account}.r2.cloudflarestorage.com`
    : env.OPENSTUDIO_S3_ENDPOINT;
  const bucket = env.OPENSTUDIO_S3_BUCKET;
  const accessKeyId = env.OPENSTUDIO_S3_ACCESS_KEY_ID;
  const secretAccessKey = env.OPENSTUDIO_S3_SECRET_ACCESS_KEY;
  const base = env.OPENSTUDIO_PUBLISH_URL;
  const region = env.OPENSTUDIO_S3_REGION;
  if (![endpoint, bucket, accessKeyId, secretAccessKey, base, region].some(Boolean))
    return undefined;
  if (!endpoint || !bucket || !accessKeyId?.trim() || !secretAccessKey?.trim() || !base)
    return 'Set the S3 endpoint or R2 account ID, bucket, access key ID, secret access key and publication URL together.';
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || (region && !/^[a-z0-9-]+$/.test(region)))
    return 'Invalid S3 bucket name or region.';
  const urls = bucketOrigins(endpoint, base, site);
  if (typeof urls === 'string') return urls;
  const { api, reader } = urls;
  return {
    endpoint: api.origin,
    region: region || (api.hostname.endsWith('.r2.cloudflarestorage.com') ? 'auto' : 'us-east-1'),
    bucket,
    accessKeyId,
    secretAccessKey,
    base: reader.href,
  };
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
  const reader = originUrl(base);
  if (
    reader?.protocol !== 'https:' ||
    reader.hostname === new URL(site.origin).hostname ||
    reader.hostname === api.hostname
  )
    return 'Set OPENSTUDIO_PUBLISH_URL to a separate HTTPS reader origin.';
  return { api, reader };
}

function purgeSettings(env: Environment) {
  const token = env.OPENSTUDIO_CF_PURGE_TOKEN;
  const zoneId = env.OPENSTUDIO_CF_ZONE_ID;
  if ((token || zoneId) && (!token?.trim() || !zoneId || !/^[0-9a-f]{32}$/.test(zoneId)))
    return 'Set OPENSTUDIO_CF_PURGE_TOKEN and OPENSTUDIO_CF_ZONE_ID together for cache purge.';
  return token && zoneId ? { token, zoneId } : undefined;
}
