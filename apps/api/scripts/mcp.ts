/** Small MCP client for the source dev server, with readable text and saved images. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const DEV_URL = 'http://127.0.0.1:6171/mcp';

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      url: { type: 'string' },
      folder: { type: 'string' },
      json: { type: 'boolean' },
      era: { type: 'string', default: 'auto' },
      size: { type: 'string' },
    },
  });
  const { name, input } = toolCall(positionals, values.size);
  const mode = protocolMode(values.era);
  const folder = resolve(values.folder ?? resolve(import.meta.dirname, '../../../.openstudio-dev'));
  const url = new URL(values.url ?? DEV_URL);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Choose an http or https MCP endpoint with --url.');
  const token = values.folder || url.href === DEV_URL ? await folderToken(folder) : undefined;
  const client = new Client(
    { name: 'openstudio-dev', title: 'OpenStudio dev client', version: '0.1.0' },
    { versionNegotiation: { mode } },
  );
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  });
  try {
    await client.connect(transport);
    if (!name) {
      const result = await client.listTools();
      process.stdout.write(
        values.json
          ? `${JSON.stringify(result)}\n`
          : `${result.tools.map((tool) => tool.name).join('\n')}\n`,
      );
      return 0;
    }
    const result = await client.callTool({ name, arguments: input });
    await printResult(result, { json: values.json, folder, name });
    return result.isError ? 1 : 0;
  } finally {
    await client.close();
  }
}

function protocolMode(era: string) {
  if (era === 'modern') return { pin: '2026-07-28' };
  if (era === 'auto' || era === 'legacy') return era;
  throw new Error('Choose --era auto, modern or legacy.');
}

function toolCall(positionals: string[], size: string | undefined) {
  const [command, target, raw] = positionals;
  validateSize(command, size);
  if (command === 'tools' && positionals.length === 1) return { name: undefined, input: {} };
  if (command === 'call' && target && positionals.length === 3) {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error("Tool arguments must be a JSON object, such as '{}'.");
    return { name: target, input: Object.fromEntries(Object.entries(parsed)) };
  }
  if ((command === 'check' || command === 'render') && target && positionals.length === 2)
    return {
      name: command === 'check' ? 'check_chart' : 'render_chart',
      input: { id: target, ...(size === undefined ? {} : { size }) },
    };
  throw new Error(
    "Use mcp tools | call <tool> '<json>' | check <id> | render <id> [--size phone].",
  );
}

function validateSize(command: string, size: string | undefined): void {
  if (size !== undefined && (command !== 'render' || size !== 'phone'))
    throw new Error('Use --size phone with render.');
}

async function folderToken(folder: string): Promise<string | undefined> {
  let token: string | undefined;
  try {
    token = (await readFile(join(folder, '.openstudio/token'), 'utf8')).trim();
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  return token;
}

async function printResult(
  result: Awaited<ReturnType<Client['callTool']>>,
  options: { json?: boolean; folder: string; name: string },
): Promise<void> {
  if (options.json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  for (const [index, block] of result.content.entries()) {
    if (block.type === 'text') process.stdout.write(`${block.text}\n`);
    else if (block.type === 'image') {
      const dir = join(options.folder, '.openstudio/logs/renders');
      await mkdir(dir, { recursive: true });
      const safeName = options.name.replace(/[^a-zA-Z0-9_-]/g, '_');
      const path = join(dir, `${Date.now()}-${index}-${safeName}.png`);
      await writeFile(path, Buffer.from(block.data, 'base64'), { flag: 'wx' });
      process.stdout.write(`${path}\n`);
    }
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`MCP client: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 2;
}
