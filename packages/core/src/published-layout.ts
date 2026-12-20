/**
 * The storage keys of a published chart and how long each may be cached (RFC 28, "Storage
 * layout"). Keys are relative to the public root and are the same on disk and in object storage.
 * Every part of a key is checked here, so no caller input can reach another chart's prefix.
 */

/** How long a published file may be cached: shared files never change, version files rarely. */
export type PublishedCache = 'shared' | 'version' | 'stable';

/** The Cache-Control header each cache class is served with. */
export const PUBLISHED_CACHE_CONTROL: Record<PublishedCache, string> = {
  shared: 'public, max-age=31536000, immutable',
  version: 'public, max-age=86400',
  stable: 'public, max-age=60',
};

/** A public id, version, hash, path or address that would make an unsafe or ambiguous key. */
export class PublishedLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PublishedLayoutError';
  }
}

/** Ten base-58 characters, so the public URL never reveals the chart's library id. */
const PUBLIC_ID = /^[1-9A-HJ-NP-Za-km-z]{10}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const PATH_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

const CONTENT_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json',
  png: 'image/png',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  woff: 'font/woff',
  wasm: 'application/wasm',
};

/** Every key of one published version, and of the chart's stable files. */
export interface PublishedLayout {
  /** `c/<publicId>/`, the stable address's prefix. */
  chart: string;
  /** `c/<publicId>/v/<n>/`, this version's prefix. */
  version: string;
  /** `runtime/<hash>/<path>` for a manifest path, with any leading `runtime/` removed. */
  runtimeFile(path: string): string;
  /** `fonts/<sha256>.woff2` for a bundled face. */
  bundledFont(hash: string): string;
}

/**
 * The keys for version `version` of the chart published as `publicId`, on runtime `runtime`.
 * @throws {PublishedLayoutError} When the id is not ten base-58 characters, the version is not a
 * positive integer, or the runtime hash is not a lowercase sha256.
 */
export function publishedLayout(
  publicId: string,
  version: number,
  runtime: string,
): PublishedLayout {
  if (!PUBLIC_ID.test(publicId))
    throw new PublishedLayoutError(`"${publicId}" is not a ten-character public id.`);
  if (!Number.isSafeInteger(version) || version < 1)
    throw new PublishedLayoutError(`Version ${version} is not a positive whole number.`);
  const runtimeHash = sha256(runtime, 'runtime');
  const chart = `c/${publicId}/`;
  return {
    chart,
    version: `${chart}v/${version}/`,
    runtimeFile: (path) => `runtime/${runtimeHash}/${relativePath(path.replace(/^runtime\//, ''))}`,
    bundledFont: (hash) => `fonts/${sha256(hash, 'font')}.woff2`,
  };
}

/** The MIME type a key is served with, from its extension. @throws {PublishedLayoutError} For an unknown extension. */
export function publishedContentType(key: string): string {
  const extension = /\.([a-z0-9]+)$/.exec(key)?.[1];
  const type = extension ? CONTENT_TYPES[extension] : undefined;
  if (!type) throw new PublishedLayoutError(`${key} has no known content type.`);
  return type;
}

/**
 * Checks the public root every absolute address is built on.
 * @throws {PublishedLayoutError} Unless it is an http or https URL ending in / with no query or hash.
 */
export function publishedBase(base: string): string {
  const parsed = URL.canParse(base) ? new URL(base) : null;
  const usable =
    parsed !== null &&
    (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
    parsed.href === base &&
    base.endsWith('/') &&
    !parsed.search &&
    !parsed.hash;
  if (!usable)
    throw new PublishedLayoutError(`"${base}" is not an absolute http(s) address ending in /.`);
  return base;
}

function sha256(value: string, what: string): string {
  if (!SHA256.test(value))
    throw new PublishedLayoutError(`The ${what} hash "${value}" is not a lowercase sha256.`);
  return value;
}

/** A relative path of plain segments: no empty, dot or dot-dot segment and no backslash. */
function relativePath(path: string): string {
  if (!path.split('/').every((segment) => PATH_SEGMENT.test(segment)))
    throw new PublishedLayoutError(`"${path}" is not a safe runtime path.`);
  return path;
}
