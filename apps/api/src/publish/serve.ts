/** Public disk objects are confined to an opaque-origin sandbox and never consult a session. */
import type { MiddlewareHandler } from 'hono';
import type { SqlDatabase } from '../db/sqlite';
import type { AppEnv } from '../router';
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
 * Serves the files published on this disk, and redirects to the ones published to a bucket since.
 * Only the runtime in this installation may execute. The sandbox gives it a null origin.
 */
export function publicFiles(
  db: SqlDatabase,
  { storage, base, movedTo }: DiskReader,
): MiddlewareHandler<AppEnv> {
  // Behind a bucket this disk is an earlier location, with undo records of its own.
  const location = movedTo ? DISK : currentLocation(db);
  return async (c) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.body(null, 405);
    const raw = c.req.path.slice('/p/'.length);
    const key = raw.endsWith('/') ? `${raw}index.html` : raw;
    const object = storedFile(db, key);
    if (!object) return c.body(null, 404);
    // Shared files never change, so a page still on this disk loads its own copies from here.
    if (movedTo && object.cache !== 'shared' && object.location !== DISK)
      return c.body(null, 302, {
        Location: `${movedTo}${raw}`,
        'Cache-Control': publicationCache.stable,
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Access-Control-Allow-Origin': '*',
      });
    const file = await storage.read(key);
    const bytes = object.cache === 'stable' ? committedBytes(db, { key, location }, file) : file;
    if (!bytes) return c.body(null, 404);
    const runtime = `${base}runtime/`;
    const policy = [
      'sandbox allow-scripts allow-downloads',
      "default-src 'none'",
      `script-src ${runtime}`,
      `style-src 'unsafe-inline' ${base}`,
      `font-src ${base}`,
      `img-src ${base} data: https:`,
      `connect-src ${base}`,
      'frame-ancestors *',
      "base-uri 'none'",
      "object-src 'none'",
      "form-action 'none'",
    ];
    return c.body(new Uint8Array(readerBytes(key, bytes, base)), 200, {
      'Content-Type': object.contentType,
      'Cache-Control': publicationCache[object.cache],
      'Content-Security-Policy': policy.join('; '),
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
  };
}
