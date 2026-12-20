/** Validate optional demo and bucket settings before opening the server database. */
import type { PublicSite } from '../public-url';
import { defaultLimits } from '../publish/journal';
import type { BucketSettings } from '../publish/r2';

type Environment = Record<string, string | undefined>;
export interface PublishingSettings {
  limits: typeof defaultLimits;
  bucket?: BucketSettings;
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

function bucketSettings(env: Environment, site: PublicSite): BucketSettings | string | undefined {
  const endpoint = env.OPENSTUDIO_R2_ENDPOINT;
  const bucket = env.OPENSTUDIO_R2_BUCKET;
  const accessKeyId = env.OPENSTUDIO_R2_ACCESS_KEY_ID;
  const secretAccessKey = env.OPENSTUDIO_R2_SECRET_ACCESS_KEY;
  const base = env.OPENSTUDIO_PUBLISH_URL;
  const region = env.OPENSTUDIO_R2_REGION;
  const token = env.OPENSTUDIO_CF_PURGE_TOKEN;
  const zoneId = env.OPENSTUDIO_CF_ZONE_ID;
  if (![endpoint, bucket, accessKeyId, secretAccessKey, base, region, token, zoneId].some(Boolean))
    return undefined;
  if (!endpoint || !bucket || !accessKeyId?.trim() || !secretAccessKey?.trim() || !base)
    return 'Set the R2 endpoint, bucket, access key ID, secret access key and publication URL together.';
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || (region && !/^[a-z0-9-]+$/.test(region)))
    return 'Invalid R2 bucket name or region.';
  const urls = bucketOrigins(endpoint, base, site);
  if (typeof urls === 'string') return urls;
  const { api, reader } = urls;
  if ((token || zoneId) && (!token?.trim() || !zoneId || !/^[0-9a-f]{32}$/.test(zoneId)))
    return 'Set OPENSTUDIO_CF_PURGE_TOKEN and OPENSTUDIO_CF_ZONE_ID together for cache purge.';
  return {
    endpoint: api.origin,
    region: region || 'auto',
    bucket,
    accessKeyId,
    secretAccessKey,
    base: reader.href,
    ...(token && zoneId ? { purge: { token, zoneId } } : {}),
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
  if (!bucket && !editorPath && !originSecret && !daily && !bytes && !writes) return undefined;
  return {
    bucket,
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
    return 'Set OPENSTUDIO_R2_ENDPOINT to an HTTPS origin.';
  const reader = originUrl(base);
  if (
    reader?.protocol !== 'https:' ||
    reader.hostname === new URL(site.origin).hostname ||
    reader.hostname === api.hostname
  )
    return 'Set OPENSTUDIO_PUBLISH_URL to a separate HTTPS reader origin.';
  return { api, reader };
}
