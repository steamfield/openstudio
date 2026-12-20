/** Public disk objects are confined to an opaque-origin sandbox and never consult a session. */
import type { MiddlewareHandler } from 'hono';
import type { SqlDatabase } from '../db/sqlite';
import type { AppEnv } from '../router';
import { committedBytes, storedFile } from './inventory';
import { type PublishStorage, publicationCache } from './storage';

/** Only the runtime in this installation may execute. The sandbox gives it a null origin. */
export function publicFiles(
  db: SqlDatabase,
  storage: PublishStorage,
  base: string,
): MiddlewareHandler<AppEnv> {
  return async (c) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.body(null, 405);
    const raw = c.req.path.slice('/p/'.length);
    const key = raw.endsWith('/') ? `${raw}index.html` : raw;
    const object = storedFile(db, key);
    if (!object) return c.body(null, 404);
    const file = await storage.read(key);
    const bytes = object.cache === 'stable' ? committedBytes(db, key, file) : file;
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
    return c.body(new Uint8Array(bytes), 200, {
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
