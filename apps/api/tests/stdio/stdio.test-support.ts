/** Drives the SDK through two pipes and forwards calls to a real loopback MCP app. */
import { onTestFinished } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { startServer } from '../../src/server';
import { runStdio } from '../../src/stdio/command';
import type { StdioDeps } from '../../src/stdio/deps';
import { mcpTestApp } from '../helpers/mcp-client';
import { tempFolder } from '../helpers/temp-folder';

/** Writes the marker the CLI requires before it contacts a folder. */
export async function configured(folder = tempFolder('stdio-')) {
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'openstudio.json'), '{}');
  return folder;
}

async function localApp() {
  const { app, records, store } = mcpTestApp();
  const requests: { name: string; arguments: Record<string, unknown>; token: string | null }[] = [];
  const server = await startServer(
    {
      async fetch(request) {
        const { params } = await request.clone().json();
        requests.push({
          name: params.name,
          arguments: params.arguments,
          token: request.headers.get('authorization'),
        });
        return app.fetch(request);
      },
    },
    0,
  );
  onTestFinished(() => server.close());
  return { requests, records, store, url: `http://127.0.0.1:${server.port}` };
}

function services(url: string, cwd: string) {
  const starts: string[] = [];
  const beats: string[] = [];
  const timers: { callback: () => void; delay: number }[] = [];
  const deps: StdioDeps = {
    cwd,
    async ensureServer(folder) {
      starts.push(folder);
      return {
        folder,
        url,
        version: 'test',
        pid: 1,
        build: 'test',
        started: false,
        startedBy: 'person',
      };
    },
    attach: ({ folder }) => ({
      async beat() {
        beats.push(folder);
      },
    }),
    setInterval(callback, delay) {
      timers.push({ callback, delay });
      return setInterval(callback, delay);
    },
    fetch,
  };
  return { starts, beats, timers, deps };
}

interface Options {
  cwd?: string;
  argument?: string;
  roots?: string[];
  overrides?: Partial<StdioDeps>;
}

/** Runs a single client session, closing the pipes and app even on an assertion failure. */
export async function session(options: Options = {}) {
  const cwd = options.cwd ?? (await configured());
  const local = await localApp();
  const runtime = services(local.url, cwd);
  const input = new PassThrough();
  const output = new PassThrough();
  const errors: string[] = [];
  const exited = runStdio(
    ['mcp', options.argument ?? '.'],
    { input, output, log: (line) => errors.push(line) },
    { ...runtime.deps, ...options.overrides },
  );
  const client = new Client(
    { name: 'test', title: 'Test Editor', version: '1' },
    {
      versionNegotiation: { mode: 'legacy' },
      capabilities: options.roots ? { roots: { listChanged: true } } : {},
    },
  );
  let lookups = 0;
  if (options.roots)
    client.setRequestHandler('roots/list', () => {
      lookups++;
      return { roots: (options.roots ?? []).map((root) => ({ uri: pathToFileURL(root).href })) };
    });
  async function close() {
    input.end();
    const status = await exited;
    await client.close();
    return status;
  }
  onTestFinished(close);
  await client.connect(new StdioServerTransport(output, input));
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });
  return { cwd, client, call, errors, lookups: () => lookups, close, ...runtime, ...local };
}

/** A complete text refusal as the SDK client sees it. */
export function refused(text: string) {
  return { isError: true, content: [{ type: 'text' as const, text }] };
}
