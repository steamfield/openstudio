/** Local-mode command, filesystem setup and process lifecycle. */
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdir, readdir, realpath, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { isChartId } from '@openstudio/library/chart-id';
import { createApp } from './app';
import { createLogger } from './logging';
import { startServer } from './server';
import { readOrCreateToken } from './token';

export interface LocalArgs {
  folder: string;
  port: number;
  open: boolean;
  token: boolean;
  host: string;
  devProxy?: string;
}

export class UsageError extends Error {
  override name = 'UsageError';
}

const HOST_REFUSAL = 'Local mode listens on this computer only. Use --host 127.0.0.1.';

export function parseLocalArgs(argv: string[], env: Record<string, string | undefined>): LocalArgs {
  if (argv[0] !== 'local')
    throw new UsageError('Usage: openstudio local [folder] [--port 6170] [--no-open] [--token]');
  let parsed: ReturnType<typeof localOptions>;
  try {
    parsed = localOptions(argv.slice(1));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw new UsageError(
      `${error.message.replace(/[\r\n]+/g, ' ')} Use openstudio local [folder] [--port 6170].`,
    );
  }
  const { values, positionals } = parsed;
  if (positionals.length > 1 || positionals[0] === '')
    throw new UsageError('Choose one folder: openstudio local [folder].');
  const port = parsePort(values.port ?? '6170');
  const host = parseHost(values.host ?? '127.0.0.1', env.OPENSTUDIO_DOCKER);
  const devProxy = values['dev-proxy'];
  if (devProxy !== undefined) validateProxy(devProxy);
  return {
    folder: resolve(positionals[0] ?? join(env.HOME || homedir(), 'OpenStudio')),
    port,
    open: !values['no-open'],
    token: values.token ?? false,
    host,
    ...(devProxy === undefined ? {} : { devProxy }),
  };
}

function parsePort(text: string): number {
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 65_535)
    throw new UsageError('Choose a port from 1 to 65535 with --port.');
  return Number(text);
}

function parseHost(host: string, docker: string | undefined): string {
  if (host !== '127.0.0.1' && !(host === '0.0.0.0' && docker === '1'))
    throw new UsageError(HOST_REFUSAL);
  return host;
}

function localOptions(args: string[]) {
  return parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      port: { type: 'string' },
      'no-open': { type: 'boolean' },
      token: { type: 'boolean' },
      host: { type: 'string' },
      'dev-proxy': { type: 'string' },
    },
  });
}

function validateProxy(value: string): void {
  try {
    const url = new URL(value);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password)
      return;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  throw new UsageError('Choose an http or https origin with --dev-proxy.');
}

export function startLines(args: {
  version: string;
  folder: string;
  charts: number;
  port: number;
}): string[] {
  return [
    `OpenStudio ${args.version}, local mode`,
    `Charts   ${join(args.folder, 'charts')} (${args.charts} charts)`,
    `Editor   http://127.0.0.1:${args.port}/`,
    'Only this computer can connect. Press Ctrl+C to stop.',
  ];
}

async function prepareFolder(path: string): Promise<string> {
  try {
    await mkdir(path, { recursive: true });
    const folder = await realpath(path);
    await mkdir(join(folder, 'charts'), { recursive: true });
    await mkdir(join(folder, '.openstudio'), { recursive: true });
    await access(join(folder, 'charts'), constants.W_OK);
    await access(join(folder, '.openstudio'), constants.W_OK);
    try {
      await writeFile(join(folder, '.openstudio/.gitignore'), '*', { flag: 'wx' });
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
    }
    return folder;
  } catch (error) {
    throw new UsageError(`Cannot write to ${path}. Choose a folder you can write to.`, {
      cause: error,
    });
  }
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function openEditor(url: string): void {
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [url], { stdio: 'ignore', detached: true });
  // Browser opening is optional: a missing opener leaves the printed URL usable.
  child.on('error', () => child.unref());
  child.unref();
}

async function main(): Promise<void> {
  const args = parseLocalArgs(process.argv.slice(2), process.env);
  const folder = await prepareFolder(args.folder);
  const token = await readOrCreateToken(folder);
  const logger = createLogger('info');
  const assets =
    args.devProxy === undefined
      ? { dir: process.env.OPENSTUDIO_ASSETS || resolve(import.meta.dirname, '../../web/dist') }
      : { devProxy: args.devProxy };
  const app = createApp({
    mode: 'local',
    folder,
    folderLabel: process.env.OPENSTUDIO_FOLDER_LABEL,
    token,
    version: APP_VERSION,
    assets,
    logger,
  });
  const charts = (await readdir(join(folder, 'charts'))).filter(
    (name) => name.endsWith('.studio.json') && isChartId(name.slice(0, -'.studio.json'.length)),
  ).length;
  let server: Awaited<ReturnType<typeof startServer>>;
  try {
    server = await startServer(app, args.port, args.host);
  } catch (error) {
    if (!hasCode(error, 'EADDRINUSE')) throw error;
    throw new UsageError(`Port ${args.port} is in use. Stop the other program or pass --port.`, {
      cause: error,
    });
  }
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      if (stopping) return;
      stopping = true;
      const deadline = setTimeout(() => process.exit(0), 5_000);
      deadline.unref();
      server.close().then(
        () => process.exit(0),
        (error: unknown) => {
          logger.error({ err: error }, 'close failed');
          process.exit(1);
        },
      );
    });
  }
  process.stdout.write(
    `${startLines({ version: APP_VERSION, folder, charts, port: server.port }).join('\n')}\n`,
  );
  if (args.open) openEditor(`http://127.0.0.1:${server.port}/`);
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    if (error instanceof UsageError) process.stderr.write(`${error.message}\n`);
    else createLogger('error').error({ err: error }, 'local server failed');
    process.exitCode = 1;
  });
}
