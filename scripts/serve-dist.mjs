/**
 * Local QA server that proves the artifact works under a real nested mount.
 * `node scripts/serve-dist.mjs ['<build commands>']` listens first, on STUDIO_TEST_PORT or a port
 * the OS picks, runs the build with STUDIO_CSP_SCRIPT_SRC set for that port, and prints the address
 * once the files are there.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
const root = resolve(process.env.STUDIO_TEST_DIST || 'apps/web/dist');
const base = process.env.STUDIO_TEST_BASE_PATH || '/';
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};
const server = createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (!path.startsWith(base)) throw new Error('Outside mount');
    const file = resolve(root, path.slice(base.length) || 'index.html');
    if (!file.startsWith(root + sep)) throw new Error('Outside artifact');
    const contents = await readFile(file);
    response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    response.end(contents);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
}).listen(Number(process.env.STUDIO_TEST_PORT || 0), '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}${base}`;
const build = process.argv[2];
if (build) {
  const env = { ...process.env, STUDIO_CSP_SCRIPT_SRC: base === '/' ? "'self'" : origin };
  const [code] = await once(spawn('sh', ['-euc', build], { env, stdio: 'inherit' }), 'exit');
  if (code !== 0) process.exit(code ?? 1);
}
console.log(`Studio QA: ${origin}`);
