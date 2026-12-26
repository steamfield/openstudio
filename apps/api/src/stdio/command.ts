/** `openstudio mcp <folder>`: an MCP server on stdio that forwards to the folder's own server. */
import * as fs from 'node:fs/promises';
import type { Readable, Writable } from 'node:stream';
import { ProtocolError, Server } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { ImportRefusedError } from '@openstudio/core/errors';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { ServerStartError } from '../background/ensure';
import { createLogger, logUnhandledError } from '../logging';
import { textResult } from '../mcp/results';
import type { StdioDeps } from './deps';
import { folderLookup } from './folder';
import { toolForwarder } from './forward';
import { listedTools } from './tools';

/** The client's side of the connection. `output` carries protocol messages only. */
export interface StdioStreams {
  input: Readable;
  output: Writable;
  /** Prints one line for a person, on stderr. */
  log(line: string): void;
}

function stdioServer(argument: string, streams: StdioStreams, deps: StdioDeps) {
  const logger = createLogger('error', { write: (line) => streams.log(line.trimEnd()) });
  // The SDK's default handshake revisions support roots/list and roots/list_changed.
  // A modern stdio session cannot receive a server-initiated roots/list request.
  const server = new Server(
    { name: 'openstudio', version: APP_VERSION },
    { capabilities: { tools: {} } },
  );
  const files = deps.files ?? fs;
  const folder = folderLookup(server, argument, deps.cwd, files);
  const forward = toolForwarder(deps, files);
  server.onerror = (error) => logUnhandledError(logger, error, 'stdio');
  server.setRequestHandler('tools/list', () => ({ tools: listedTools() }));
  server.setRequestHandler('tools/call', async ({ params }, { mcpReq }) => {
    try {
      const client = server.getClientVersion();
      if (!client)
        throw new ServerStartError('Initialize the MCP connection before calling tools.');
      return await forward.call(await folder(), params, client, mcpReq.signal);
    } catch (error) {
      if (error instanceof ProtocolError) throw error;
      const expected = error instanceof ServerStartError || error instanceof ImportRefusedError;
      if (!expected) logUnhandledError(logger, error, String(mcpReq.id));
      const message = expected
        ? error.message
        : 'OpenStudio could not finish that. The server log has the details.';
      return { ...textResult(message), isError: true };
    }
  });
  return { server, forward };
}

/**
 * Serves until the client closes input, then releases all heartbeats.
 * @throws Error if the SDK cannot connect to the supplied streams.
 */
export async function runStdio(
  argv: string[],
  streams: StdioStreams,
  deps: StdioDeps,
): Promise<number> {
  if (argv.length !== 2 || !argv[1] || argv[1].startsWith('-')) {
    streams.log('Use openstudio mcp <folder>.');
    return 1;
  }
  const { server, forward } = stdioServer(argv[1], streams, deps);
  const closed = new Promise<void>((done) => {
    server.onclose = done;
  });
  try {
    await server.connect(new StdioServerTransport(streams.input, streams.output));
    await closed;
    return 0;
  } finally {
    forward.close();
  }
}
