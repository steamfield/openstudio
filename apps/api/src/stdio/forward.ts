/** Forwards stateless tool calls and keeps each joined folder alive until stdin closes. */
import { join } from 'node:path';
import {
  type CallToolRequest,
  type CallToolResult,
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  type Implementation,
  isCallToolResult,
  isJSONRPCErrorResponse,
  isJSONRPCResultResponse,
  PROTOCOL_VERSION_META_KEY,
  ProtocolError,
} from '@modelcontextprotocol/server';
import { ImportRefusedError } from '@openstudio/core/errors';
import { type EnsuredServer, ServerStartError } from '../background/ensure';
import { fileArguments } from './data-file';
import type { FileAccess, StdioDeps } from './deps';
import { acceptsFile } from './tools';

const HTTP_VERSION = '2026-07-28';
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;
const BEAT_MS = 60_000;
// A tool added on the server may write, so only replay known reads.
const READS = new Set([
  'list_charts',
  'list_chart_types',
  'read_chart',
  'list_operations',
  'compute_rows',
  'check_chart',
  'render_chart',
  'list_projects',
]);

type Params = CallToolRequest['params'];

async function requestBody(params: Params, client: Implementation, files: FileAccess) {
  const args = params.arguments;
  const sent = args && (await fileArguments(params.name, args, files));
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      ...params,
      arguments: sent?.args,
      _meta: {
        ...params._meta,
        [PROTOCOL_VERSION_META_KEY]: HTTP_VERSION,
        [CLIENT_CAPABILITIES_META_KEY]: {},
        [CLIENT_INFO_META_KEY]: client,
      },
    },
  });
  if (new TextEncoder().encode(body).length > MAX_REQUEST_BYTES) {
    const path = acceptsFile(params.name) && args?.dataFile;
    throw new ImportRefusedError(
      `The request${path ? ` for ${path}` : ''} exceeds 4 MiB. Send fewer rows or columns.`,
    );
  }
  return { body, note: sent?.note };
}

async function authorization(folder: string, files: FileAccess): Promise<Record<string, string>> {
  try {
    const token = (await files.readFile(join(folder, '.openstudio', 'token'), 'utf8')).trim();
    return { Authorization: `Bearer ${token}` };
  } catch (cause) {
    if (cause instanceof Error && 'code' in cause && cause.code === 'ENOENT') return {};
    throw new ServerStartError(
      `Cannot read the OpenStudio token for ${folder}. Check the folder permissions.`,
      { cause },
    );
  }
}

class ConnectionDropped extends Error {}

async function send(
  server: EnsuredServer,
  request: RequestInit,
  fetch: StdioDeps['fetch'],
): Promise<CallToolResult> {
  let reply: unknown;
  try {
    const response = await fetch(new URL('/mcp', server.url), request);
    if (response.status === 403) {
      await response.body?.cancel();
      throw new ServerStartError(
        `OpenStudio denied access to ${server.folder}. Check the folder’s token.`,
      );
    }
    reply = await response.json();
  } catch (cause) {
    if (
      cause instanceof ServerStartError ||
      request.signal?.aborted ||
      cause instanceof SyntaxError
    )
      throw cause;
    throw new ConnectionDropped('Lost the OpenStudio connection.', { cause });
  }
  if (isJSONRPCErrorResponse(reply)) {
    const { code, message, data } = reply.error;
    throw ProtocolError.fromError(code, message, data);
  }
  if (!isJSONRPCResultResponse(reply) || !isCallToolResult(reply.result))
    throw new Error('Invalid MCP tool response.');
  return reply.result;
}

/**
 * Finds each folder's server anew for every call, because the port of one that stopped can belong to
 * another folder's server by then. Concurrent calls share the search, and each server one heartbeat.
 */
function connections(deps: StdioDeps) {
  const pending = new Map<string, Promise<EnsuredServer>>();
  const beats = new Map<string, { server: EnsuredServer; timer: ReturnType<typeof setInterval> }>();
  let closed = false;
  function stopBeat(folder: string) {
    clearInterval(beats.get(folder)?.timer);
    beats.delete(folder);
  }
  function keepAlive(folder: string, server: EnsuredServer) {
    if (closed) return;
    const beating = beats.get(folder)?.server;
    if (beating?.pid === server.pid && beating.url === server.url) return;
    stopBeat(folder);
    const attachment = deps.attach(server);
    const beat = () => void attachment.beat();
    beat();
    beats.set(folder, { server, timer: deps.setInterval(beat, BEAT_MS) });
  }
  return {
    ensure(folder: string) {
      const known = pending.get(folder);
      if (known) return known;
      const finding = deps
        .ensureServer(folder)
        .then((server) => {
          keepAlive(folder, server);
          return server;
        })
        .finally(() => pending.delete(folder));
      pending.set(folder, finding);
      return finding;
    },
    close() {
      closed = true;
      for (const folder of beats.keys()) stopBeat(folder);
    },
  };
}

async function retryAfterDrop(
  name: string,
  attempt: () => Promise<CallToolResult>,
  rejoin: () => Promise<EnsuredServer>,
) {
  try {
    return await attempt();
  } catch (cause) {
    if (!(cause instanceof ConnectionDropped)) throw cause;
    if (!READS.has(name)) {
      const warning = 'The connection dropped. Read the chart before trying again.';
      // Even a failed restart cannot tell the agent whether the write landed.
      try {
        await rejoin();
      } catch (restart) {
        throw new ServerStartError(warning, { cause: new AggregateError([cause, restart]) });
      }
      throw new ServerStartError(warning, { cause });
    }
  }
  try {
    return await attempt();
  } catch (cause) {
    if (!(cause instanceof ConnectionDropped)) throw cause;
    throw new ServerStartError('The connection dropped again. Try the read again.', { cause });
  }
}

/**
 * Connects after validation, replacing a dropped connection once without replaying writes.
 * @throws ImportRefusedError for invalid files or oversized requests, ServerStartError for
 * folder or connection refusals, ProtocolError for an HTTP tool protocol error and Error
 * for an unexpected response from the server.
 */
export function toolForwarder(deps: StdioDeps, files: FileAccess) {
  const servers = connections(deps);
  async function call(folder: string, params: Params, client: Implementation, signal: AbortSignal) {
    const { body, note } = await requestBody(params, client, files);
    signal.throwIfAborted();
    async function attempt() {
      const server = await servers.ensure(folder);
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'Mcp-Protocol-Version': HTTP_VERSION,
        'Mcp-Method': 'tools/call',
        'Mcp-Name': params.name,
        ...(await authorization(server.folder, files)),
      };
      return send(server, { method: 'POST', headers, body, signal, redirect: 'error' }, deps.fetch);
    }
    const reply = await retryAfterDrop(params.name, attempt, () => servers.ensure(folder));
    return note && !reply.isError
      ? { ...reply, content: [...reply.content, { type: 'text' as const, text: note }] }
      : reply;
  }
  return { call, close: servers.close };
}
