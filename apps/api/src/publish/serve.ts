/** Public disk objects are confined to an opaque-origin sandbox and never consult a session. */
import type { Context, MiddlewareHandler } from 'hono';
import type { SqlDatabase } from '../db/sqlite';
import type { AppEnv } from '../router';
import { fileKey, publishedAddress } from './addresses';
import { committedBytes, storedFile } from './inventory';
import { currentLocation, DISK } from './location';
import { type PublishStorage, publicationCache } from './storage';

// Older editions contain the origin they were built on, even after a later
// republish. Only rebind URLs emitted by embedFolder, never the chart JSON,
// author text, CSV or external links. Keep the committed files immutable.
function readerBytes(key: string, bytes: Uint8Array, base: string) {
  if (!key.startsWith('c/')) return bytes;
  const html = key.endsWith('/index.html');
  if (!html && !key.endsWith('/fonts/fonts.css')) return bytes;
  const source = new TextDecoder().decode(bytes);
  const resource = html
    ? /(<link rel="(?:canonical|stylesheet|alternate)"(?: type="text\/csv")? href="|<meta property="og:(?:url|image)" content="|<img src="|<script type="module" src=")https?:\/\/[^"/]+\/p\//g
    : /(src: url\(")https?:\/\/[^"/]+\/p\//g;
  const bound = source.replace(resource, (_, attribute: string) => attribute + base);
  // A sandboxed reader cannot use the private editor's default /favicon.ico.
  const text = html ? bound.replace('</head>', '<link rel="icon" href="data:,"></head>') : bound;
  return text === source ? bytes : new TextEncoder().encode(text);
}

interface DiskReader {
  /** The server's own disk. */
  storage: PublishStorage;
  /** This server's own reader address, ending in `/p/`. */
  base: string;
  /** The reader address of the bucket that new charts go to, when there is one. */
  movedTo?: string;
}

/**
 * Serves the files published on this disk, and redirects to the ones last written to a bucket.
 * Only the runtime in this installation may execute. The sandbox gives it a null origin.
 */
export function publicFiles(
  db: SqlDatabase,
  { storage, base, movedTo }: DiskReader,
): MiddlewareHandler<AppEnv> {
  return async (c) => {
    // Behind a bucket this disk is an earlier location, with undo records of its own.
    const location = movedTo ? DISK : currentLocation(db);
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.body(null, 405);
    const path = c.req.path.slice('/p/'.length);
    const key = fileKey(path);
    const object = storedFile(db, key);
    if (!object) return c.body(null, 404);
    if (!isHere(object, location))
      return elsewhere(c, publishedAddress(db, path, { base: movedTo ?? base, disk: base }), base);
    const file = await storage.read(key);
    const bytes = object.cache === 'stable' ? committedBytes(db, { key, location }, file) : file;
    if (!bytes) return c.body(null, 404);
    return c.body(new Uint8Array(readerBytes(key, bytes, base)), 200, {
      'Content-Type': object.contentType,
      'Cache-Control': publicationCache[object.cache],
      'Content-Security-Policy': pagePolicy(base),
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
  };
}

/** Shared files never change, so a page still on this disk loads its own copies from here. */
function isHere(object: { cache: string; location: string }, location: string): boolean {
  return object.cache === 'shared' || !object.location || object.location === location;
}

/**
 * Sends a reader to where a chart was last written. This disk may still hold an older copy, of a
 * chart corrected or taken down since, so with nowhere else to go the answer is 404.
 */
function elsewhere(c: Context<AppEnv>, address: string | undefined, base: string): Response {
  if (!address || address.startsWith(base)) return c.body(null, 404);
  return c.body(null, 302, {
    Location: address,
    'Cache-Control': publicationCache.stable,
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Access-Control-Allow-Origin': '*',
  });
}

/** Lets a page run only this server's runtime, in a sandbox that gives it a null origin. */
function pagePolicy(base: string): string {
  return [
    'sandbox allow-scripts allow-downloads',
    "default-src 'none'",
    `script-src ${base}runtime/`,
    `style-src 'unsafe-inline' ${base}`,
    `font-src ${base}`,
    `img-src ${base} data: https:`,
    `connect-src ${base}`,
    'frame-ancestors *',
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'none'",
  ].join('; ');
}
