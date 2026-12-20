/** Serves editor assets within their real directory, or forwards to the development origin. */
import { realpathSync } from 'node:fs';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import type { ServerTag } from '@openstudio/library/location';
import { type Context, Hono, type Next } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getMimeType } from 'hono/utils/mime';
import { apiPath } from './paths';
import type { AppEnv } from './router';

/** The editor files, embedded bundle or development server to serve. */
export type AssetSource =
  | { dir: string }
  | { devProxy: string }
  | { embedded: ReadonlyMap<string, Uint8Array<ArrayBuffer>> };

/** Encodes server settings in the editor page metadata. */
export function serverTagHtml(tag: ServerTag): string {
  const content = JSON.stringify(tag).replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[char] ?? char;
  });
  return `<meta name="openstudio-server" content="${content}">`;
}

function inject(html: string, tag: ServerTag): string {
  const clean = html.replace(
    /<meta\b[^>]*\sname\s*=\s*(?:"openstudio-server"|'openstudio-server'|openstudio-server(?=[\s/>]))[^>]*>/gi,
    '',
  );
  return /<\/head\s*>/i.test(clean)
    ? clean.replace(/<\/head\s*>/i, () => `${serverTagHtml(tag)}</head>`)
    : `${serverTagHtml(tag)}${clean}`;
}

function decodedPath(path: string): string | undefined {
  if (/%2f|%5c/i.test(path)) return;
  try {
    const decoded = decodeURIComponent(path);
    if (
      decoded.includes('\\') ||
      decoded.includes('\0') ||
      decoded.split('/').some((part) => part === '..' || part === '.')
    )
      return;
    return `/${decoded.split('/').filter(Boolean).join('/')}`;
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return;
  }
}

async function safeFile(root: string, path: string): Promise<string | undefined> {
  let candidate = root;
  try {
    for (const part of path.split('/').filter(Boolean)) {
      candidate = join(candidate, part);
      if ((await lstat(candidate)).isSymbolicLink()) throw new HTTPException(404);
    }
    const resolved = await realpath(candidate);
    const inside = relative(root, resolved);
    if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside))
      throw new HTTPException(404);
    if (!(await lstat(resolved)).isFile()) return;
    return resolved;
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !('code' in error) ||
      (error.code !== 'ENOENT' && error.code !== 'ENOTDIR')
    )
      throw error;
    return;
  }
}

/** Builds asset routes, resolving dynamic server settings for each request.
 * @throws Filesystem or proxy errors when the asset source cannot be read.
 */
export function assetRoutes(
  options: AssetSource,
  tag: ServerTag | ((c: Context<AppEnv>) => ServerTag),
): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const root = 'dir' in options ? realpathSync(options.dir) : undefined;
  app.all('*', async (c, next) => {
    if (apiPath(c.req.path)) return next();
    if (c.get('session') && c.req.method !== 'GET' && c.req.method !== 'HEAD') return next();
    const requestTag = () => (typeof tag === 'function' ? tag(c) : tag);
    if ('devProxy' in options) {
      return proxy(c.req.raw, options.devProxy, requestTag);
    }
    const read = async (path: string) => {
      if ('embedded' in options) return options.embedded.get(path);
      if (root === undefined) return;
      const file = await safeFile(root, path);
      return file === undefined ? undefined : readFile(file);
    };
    return serveFile(c, next, read, requestTag);
  });
  return app;
}

async function serveFile(
  c: Context<AppEnv>,
  next: Next,
  read: (path: string) => Promise<Uint8Array<ArrayBuffer> | undefined>,
  tag: () => ServerTag,
) {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next();
  const path = decodedPath(c.req.path);
  if (path === undefined) return c.body(null, 404);
  const requested = await read(path);
  const isIndex = path === '/index.html' || (requested === undefined && extname(path) === '');
  const bytes = isIndex ? await read('/index.html') : requested;
  if (bytes === undefined) return next();
  if (isIndex) {
    c.header('Cache-Control', 'no-store');
    return c.html(inject(new TextDecoder().decode(bytes), tag()));
  }
  return c.body(bytes, 200, {
    'Content-Type': getMimeType(path) ?? 'application/octet-stream',
  });
}

async function proxy(request: Request, origin: string, tag: () => ServerTag): Promise<Response> {
  const url = new URL(request.url);
  const target = new URL(origin);
  target.pathname = url.pathname;
  target.search = url.search;
  const headers = endToEndHeaders(request.headers);
  for (const name of ['host', 'x-openstudio-token', 'cookie', 'proxy-authorization'])
    headers.delete(name);
  const response = await fetch(new Request(target, new Request(request, { headers })), {
    redirect: 'manual',
  });
  const outputHeaders = endToEndHeaders(response.headers);
  for (const name of ['content-length', 'content-encoding']) outputHeaders.delete(name);
  const isHtml = response.headers.get('content-type')?.includes('text/html');
  if (isHtml) {
    outputHeaders.delete('etag');
    outputHeaders.set('cache-control', 'no-store');
  }
  return new Response(isHtml ? inject(await response.text(), tag()) : response.body, {
    status: response.status,
    headers: outputHeaders,
  });
}

const HOP_BY_HOP = [
  'connection',
  'keep-alive',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'proxy-connection',
];

function endToEndHeaders(source: Headers): Headers {
  const headers = new Headers(source);
  const nominated = (headers.get('connection') ?? '').split(',').map((name) => name.trim());
  for (const name of [...HOP_BY_HOP, ...nominated]) {
    if (/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) headers.delete(name);
  }
  return headers;
}

/** Read only the server's own build, without editor tag injection or an SPA fallback.
 * @throws When a required runtime file is missing, malformed or unreadable.
 */
export async function embedAsset(source: AssetSource, name: string): Promise<Uint8Array> {
  if (!/^(?:files\.json|embed\.js|runtime\/(?:[\w-]+\/)*[\w.-]+)$/.test(name))
    throw new Error('Unexpected embed file.');
  const path = `/embed/${name}`;
  if ('devProxy' in source) {
    const response = await fetch(new URL(path, source.devProxy), {
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Missing development embed asset.');
    return new Uint8Array(await response.arrayBuffer());
  }
  const file = 'dir' in source ? await safeFile(await realpath(source.dir), path) : undefined;
  const bytes = 'embedded' in source ? source.embedded.get(path) : file && (await readFile(file));
  if (!bytes) throw new Error('Missing embed asset.');
  return bytes;
}
