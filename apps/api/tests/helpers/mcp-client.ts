/** Builds real MCP apps and clients for both supported protocol eras. */

import { resolve } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { NO_FOLDER_SETTINGS } from '@openstudio/library/folder-settings';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { type AppOptions, createApp } from '../../src/app';
import {
  createServerGeography,
  type GeographyLoader,
  type ServerGeography,
} from '../../src/geography';
import { createLogger } from '../../src/logging';
import type { RenderDeps, ToolContext } from '../../src/mcp/run';
import { createPresence } from '../../src/presence';
import type { RouteStore } from '../../src/routes/charts';
import type { LogRecord } from './app';

/** Modern protocol metadata sent with test calls. */
export const ENVELOPE = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1.0' },
};
/** Headers shared by in-process MCP requests. */
export const MCP_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
  host: '127.0.0.1',
};
/** Public tool names advertised by the server. */
export const TOOL_NAMES = [
  'list_chart_types',
  'list_charts',
  'read_chart',
  'create_chart',
  'change_chart',
  'duplicate_chart',
  'replace_data',
  'list_operations',
  'compute_rows',
  'check_chart',
  'render_chart',
  'list_projects',
  'create_project',
  'update_project',
  'delete_project',
  'move_charts',
];

interface McpTestOptions {
  folderSettings?: AppOptions['folderSettings'];
  store?: RouteStore;
  render?: RenderDeps | null;
  logArgs?: boolean;
  now?(): number;
  newId?(): string;
  /** Loads bundled boundary sets for this server; the real `loadGeography` unless given. */
  loadGeography?: GeographyLoader;
  geography?: ServerGeography;
}

/** A fresh createApp and real memory store; no sockets or network stubs. */
export function mcpTestApp(options: McpTestOptions = {}) {
  const records: LogRecord[] = [];
  const logger = createLogger('debug', {
    write: (line: string) => {
      records.push(JSON.parse(line));
    },
  });
  let nextId = 0;
  const store = options.store ?? createMemoryStore();
  const mcp: AppOptions['mcp'] = {
    origin: 'http://127.0.0.1',
    newId: options.newId ?? (() => `chart-${++nextId}`),
    render: options.render ?? null,
    logArgs: options.logArgs,
  };
  const presence = createPresence(options.now ?? (() => 100));
  const geography = options.geography ?? createServerGeography(options.loadGeography);
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    folderSettings: options.folderSettings,
    token: 'test-token',
    version: 'test-version',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store,
    logger,
    now: options.now ?? (() => 100),
    presence,
    geography,
    mcp,
  });
  const context: ToolContext = {
    ...mcp,
    folder: {
      path: '/tmp/example',
      settings: () => options.folderSettings?.current() ?? NO_FOLDER_SETTINGS,
    },
    now: options.now ?? (() => 100),
    store,
    logger,
    member: null,
    openChart: () => presence.openChart(null),
    requestOpen: (id) => presence.requestOpen(null, id),
    boundaries: geography,
    clientName: 'An agent',
    call: {},
  };
  const post = (body: unknown, headers: HeadersInit = {}) => {
    const merged = new Headers(MCP_HEADERS);
    new Headers(headers).forEach((value, name) => {
      merged.set(name, value);
    });
    return app.request('/mcp', { method: 'POST', headers: merged, body: JSON.stringify(body) });
  };
  return { app, store: context.store, context, records, post };
}

/** SDK client on Streamable HTTP, pinned to either protocol era. */
export async function mcpClient(options: McpTestOptions & { era: 'modern' | 'legacy' }) {
  const fixture = mcpTestApp(options);
  const fetchApp = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const headers = new Headers(request.headers);
    headers.set('host', '127.0.0.1');
    return Promise.resolve(fixture.app.request(new Request(request, { headers })));
  };
  const client = new Client(
    { name: 'test', version: '1.0' },
    {
      versionNegotiation: { mode: options.era === 'modern' ? { pin: '2026-07-28' } : 'legacy' },
    },
  );
  const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), {
    fetch: fetchApp,
  });
  await client.connect(transport);
  return { ...fixture, client, transport };
}

/** Fail at the injected store boundary without replacing a tool handler. */
export function failingReadStore(): RouteStore {
  const fail = async () => {
    throw new Error('Injected store read failure');
  };
  return { ...createMemoryStore(), get: fail, list: fail };
}
