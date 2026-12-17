/** Covers `openstudio --help` and `openstudio local --help`: the full pages, and near misses that stay invalid. */
import { afterEach, expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { processes, temp } from './cli.test-support';

afterEach(async () => {
  for (const child of processes.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = new Promise<void>((done) => child.once('exit', () => done()));
      child.kill('SIGKILL');
      await exit;
    }
  }
});

/** Runs the package entry in an empty working folder with HOME set to an empty home. */
async function runInFreshHome(argv: string[]) {
  const home = await temp();
  const work = await temp();
  const child = spawn(
    process.execPath,
    [resolve(import.meta.dirname, '../../src/bin.ts'), ...argv],
    {
      cwd: work,
      env: {
        ...process.env,
        HOME: home,
        OPENSTUDIO_ASSETS: join(work, 'missing'),
        // Bun keeps its transpiler cache under HOME; off, the home holds only what OpenStudio writes.
        BUN_RUNTIME_TRANSPILER_CACHE_PATH: '0',
      },
    },
  );
  processes.push(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    stdout += text;
  });
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    stderr += text;
  });
  const status = await new Promise<number | null>((done, reject) => {
    child.once('error', reject);
    child.once('close', done);
  });
  return { status, stdout, stderr, home: await readdir(home), work: await readdir(work) };
}

const COMMANDS_PAGE = `Usage: openstudio <command> [options]

Commands
  local [folder]                        Start the editor and MCP server for a chart folder
  backup [folder]                       Back up a chart folder into its backups folder
  restore <backup folder> <new folder>  Restore a backup into a new or empty folder

Options
  --help         Show this page. Run openstudio local --help for local options
  --version, -v  Print the version
`;

const LOCAL_PAGE = `Usage: openstudio local [folder] [options]

Starts the editor and MCP server for a chart folder. The folder defaults to
~/OpenStudio and is created if it doesn't exist. A browser opens on the editor
unless you pass --no-open.

Options
  --port <port>        The port to listen on, 1 to 65535 (default 6170)
  --no-open            Print the editor address without opening a browser
  --token              Require the printed token link in the editor and a bearer token on /mcp
  --host <address>     127.0.0.1, or 0.0.0.0 inside the Docker image (default 127.0.0.1)
  --log-level <level>  trace, debug, info, warn, error, fatal, silent (default info)
  --log-mcp-args       Log up to 4 KB of arguments per MCP call. May include private data
  --public-url <url>   Set the HTTP or HTTPS origin. Enables token mode outside accounts mode
  --trust-proxy        Trust forwarded headers from a proxy. Requires a public URL

Example
  openstudio local ./example-charts --port 6170 --no-open

Connect an agent: https://studio.steamfield.io/docs/agents/connect-an-agent/
`;

test('--help lists the commands and exits without starting anything', async () => {
  expect(await runInFreshHome(['--help'])).toEqual({
    status: 0,
    stdout: COMMANDS_PAGE,
    stderr: '',
    home: [],
    work: [],
  });
});

test('local --help lists the public local options and exits without starting anything', async () => {
  expect(await runInFreshHome(['local', '--help'])).toEqual({
    status: 0,
    stdout: LOCAL_PAGE,
    stderr: '',
    home: [],
    work: [],
  });
});

test.each([
  ['--help after the command', ['--help', 'local'], 'Choose the local command.'],
  ['--help beside a local option', ['local', '--help', '--no-open'], 'Unknown option --help.'],
])('%s stays an invalid argument', async (_, argv, refusal) => {
  expect(await runInFreshHome(argv)).toEqual({
    status: 1,
    stdout: '',
    stderr: `${refusal} Use openstudio local [folder] [--port 6170].\n`,
    home: [],
    work: [],
  });
});
