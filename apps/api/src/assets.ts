/** Serves editor assets within their real directory, or forwards to the development origin. */
import { realpathSync } from 'node:fs';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { type Context, Hono, type Next } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getMimeType } from 'hono/utils/mime';
import type { AppOptions } from './app';

export interface ServerTag {
  token: string;
  folder: string;
  version: string;
}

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
    return decoded;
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

export function assetRoutes(options: AppOptions['assets'], tag: ServerTag): Hono {
  const app = new Hono();
  const root = 'dir' in options ? realpathSync(options.dir) : undefined;
  app.all('*', async (c, next) => {
    if (c.req.path === '/_studio' || c.req.path.startsWith('/_studio/')) return next();
    if ('devProxy' in options) {
      return proxy(c.req.raw, options.devProxy, tag);
    }
    return serveFile(c, next, root, tag);
  });
  return app;
}

async function serveFile(c: Context, next: Next, root: string | undefined, tag: ServerTag) {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next();
  const path = decodedPath(c.req.path);
  if (path === undefined || root === undefined) return c.body(null, 404);
  const requested = await safeFile(root, path);
  const isIndex = path === '/index.html' || (requested === undefined && extname(path) === '');
  const file = isIndex ? await safeFile(root, '/index.html') : requested;
  if (file === undefined) return next();
  const bytes = await readFile(file);
  if (isIndex) {
    c.header('Cache-Control', 'no-store');
    return c.html(inject(bytes.toString('utf8'), tag));
  }
  return c.body(bytes, 200, { 'Content-Type': getMimeType(file) ?? 'application/octet-stream' });
}

async function proxy(request: Request, origin: string, tag: ServerTag): Promise<Response> {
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
  return new Response(isHtml ? inject(await response.text(), tag) : response.body, {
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
