import { lstat, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { ProxyOptions } from 'vite';
import type { BrowserCommand } from 'vitest/node';
import { type LocalServer, startLocalServer } from './local-server-process';
import { setLocalWritesBlocked } from './local-write-permissions';

const servers = new Map<string, LocalServer>();

function serverFor(token: string): LocalServer {
  const server = servers.get(token);
  if (!server) throw new Error('No local test server owns this token. Start it first.');
  return server;
}

async function filePath(server: LocalServer, path: string) {
  const file = resolve(server.folder, path);
  const inside = relative(server.folder, file);
  if (!inside || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside))
    throw new Error('Local test file paths must stay under their temporary folder.');
  let current = server.folder;
  for (const part of inside.split(sep)) {
    current = resolve(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink())
        throw new Error('Local test file paths cannot follow links.');
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    }
  }
  return file;
}

export const localServerCommands = {
  localMcp: (async (_, token: string, name: string, args: Record<string, unknown>) => {
    const server = serverFor(token);
    const response = await fetch(`${server.origin}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'Mcp-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': name,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name,
          arguments: args,
          _meta: {
            'io.modelcontextprotocol/protocolVersion': '2026-07-28',
            'io.modelcontextprotocol/clientCapabilities': {},
            'io.modelcontextprotocol/clientInfo': {
              name: 'claude-code',
              title: 'Claude Code',
              version: '1',
            },
          },
        },
      }),
    });
    if (!response.ok)
      throw new Error(`MCP returned HTTP ${response.status}: ${await response.text()}`);
    return response.json();
  }) satisfies BrowserCommand<[string, string, Record<string, unknown>]>,
  localStart: (async ({ project }) => {
    const origin = project.vite.resolvedUrls?.local[0];
    if (!origin) throw new Error('Vitest has no dev-server origin for the local server proxy.');
    const server = await startLocalServer(origin);
    servers.set(server.token, server);
    return {
      token: server.token,
      folder: server.folder,
      version: server.version,
      port: server.port,
    };
  }) satisfies BrowserCommand,
  localDispose: (async (_, token: string) => {
    const server = serverFor(token);
    try {
      await server.dispose();
    } finally {
      servers.delete(token);
    }
  }) satisfies BrowserCommand<[string]>,
  localStop: (async (_, token: string) => serverFor(token).stop()) satisfies BrowserCommand<
    [string]
  >,
  localRestart: (async (_, token: string) => serverFor(token).restart()) satisfies BrowserCommand<
    [string]
  >,
  localBlockWrites: (async (_, token: string, blocked: boolean) =>
    setLocalWritesBlocked(serverFor(token).folder, blocked)) satisfies BrowserCommand<
    [string, boolean]
  >,
  localRead: (async (_, token: string, path: string) =>
    readFile(await filePath(serverFor(token), path), 'utf8')) satisfies BrowserCommand<
    [string, string]
  >,
  localWrite: (async (_, token: string, path: string, text: string) => {
    await writeFile(await filePath(serverFor(token), path), text, 'utf8');
  }) satisfies BrowserCommand<[string, string, string]>,
  localLink: (async (_, token: string, target: string, path: string) => {
    const server = serverFor(token);
    await symlink(await filePath(server, target), await filePath(server, path));
  }) satisfies BrowserCommand<[string, string, string]>,
  localCharts: (async (_, token: string) =>
    (await readdir(resolve(serverFor(token).folder, 'charts'))).sort()) satisfies BrowserCommand<
    [string]
  >,
};

/** Select per request: browser files may run concurrently against distinct servers. */
export const localServerProxy: ProxyOptions = {
  target: 'http://127.0.0.1',
  configure(proxy) {
    proxy.on('error', (error, _request, response) => {
      if ('code' in error && error.code === 'ECONNREFUSED') response.destroy(error);
    });
    proxy.before('web', 'stream', (request, response, options) => {
      const token = request.headers['x-openstudio-token'];
      const server = typeof token === 'string' ? servers.get(token) : undefined;
      if (!server) {
        response.writeHead(503);
        response.end('No local test server matches this request.');
        return true;
      }
      request.headers.origin = server.origin;
      request.headers.host = new URL(server.origin).host;
      options.target = new URL(server.origin);
    });
  },
};
