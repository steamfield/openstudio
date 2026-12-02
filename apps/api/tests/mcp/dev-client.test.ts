import { afterEach, expect, test } from 'bun:test';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { TOOL_NAMES } from '../helpers/mcp-client';
import { processHarness } from '../helpers/process';
import { until } from '../helpers/until';

const harness = processHarness();
afterEach(async () => harness.cleanup());
const root = resolve(import.meta.dirname, '../../../..');
const script = resolve(root, 'apps/api/scripts/mcp.ts');
const main = resolve(root, 'apps/api/src/main.ts');
const assets = resolve(root, 'apps/api/tests/fixtures/assets');

async function server(token = false) {
  const folder = await harness.temp();
  const running = await harness.startLocal(
    (port) => [
      process.execPath,
      main,
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
      ...(token ? ['--token'] : []),
    ],
    root,
    { ...process.env, OPENSTUDIO_ASSETS: assets },
  );
  return { folder, url: `http://127.0.0.1:${running.port}/mcp` };
}

test.each(['modern', 'legacy'])('dev client lists all tools on %s', async (era) => {
  const { folder, url } = await server();
  const result = await harness.command(
    [process.execPath, script, 'tools', '--url', url, '--era', era],
    root,
  );
  expect(result).toEqual({ status: 0, stdout: `${TOOL_NAMES.join('\n')}\n`, stderr: '' });
  const called = await harness.command(
    [
      process.execPath,
      script,
      'call',
      'list_charts',
      '{"query":"missing-cli-chart"}',
      '--url',
      url,
      '--era',
      era,
    ],
    root,
  );
  expect(called).toEqual({
    status: 0,
    stdout: 'No charts match "missing-cli-chart".\n',
    stderr: '',
  });
  let contents = '';
  await until('tool call in MCP log', async () => {
    try {
      contents = await readFile(join(folder, '.openstudio/logs/mcp.log'), 'utf8');
      return contents.length > 0;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
      throw error;
    }
  });
  expect(
    contents
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).era),
  ).toEqual([era]);
});

test('dev client returns 1 and prints a tool refusal', async () => {
  const { url } = await server();
  const result = await harness.command(
    [process.execPath, script, 'call', 'read_chart', '{"id":"missing-chart"}', '--url', url],
    root,
  );
  expect(result).toEqual({
    status: 1,
    stdout: 'There is no chart missing-chart.\n',
    stderr: '',
  });
});

test('dev client returns 2 for an unreachable server', async () => {
  const port = await harness.freePort();
  const result = await harness.command(
    [process.execPath, script, 'tools', '--url', `http://127.0.0.1:${port}/mcp`],
    root,
  );
  expect(result.status).toBe(2);
  expect(result.stdout).toBe('');
  expect(result.stderr.length).toBeGreaterThan(0);
});

test('dev client writes an image block and prints its path', async () => {
  const folder = await harness.temp();
  await mkdir(join(folder, '.openstudio'));
  await writeFile(join(folder, '.openstudio/token'), 'a'.repeat(64));
  const running = await harness.startLocal(
    (port) => [
      process.execPath,
      resolve(root, 'apps/api/tests/fixtures/mcp/image-server.ts'),
      String(port),
    ],
    root,
  );
  const result = await harness.command(
    [
      process.execPath,
      script,
      'render',
      'chart-1',
      '--size',
      'phone',
      '--url',
      `http://127.0.0.1:${running.port}/mcp`,
      '--folder',
      folder,
      '--era',
      'modern',
    ],
    root,
  );
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  const dir = join(folder, '.openstudio/logs/renders');
  const files = await readdir(dir);
  expect(files).toHaveLength(1);
  expect(files[0]).toMatch(/^.+-render_chart\.png$/);
  const path = join(dir, files[0]);
  expect(result.stdout).toBe(`{"id":"chart-1","size":"phone"}\n${path}\n`);
  const checked = await harness.command(
    [
      process.execPath,
      script,
      'check',
      'chart-1',
      '--url',
      `http://127.0.0.1:${running.port}/mcp`,
      '--folder',
      folder,
      '--era',
      'modern',
    ],
    root,
  );
  expect(checked).toEqual({ status: 0, stdout: '{"id":"chart-1"}\n', stderr: '' });
  expect(await readFile(path)).toEqual(Buffer.from([1, 2, 3, 4]));
});

test('folder supplies the token and json prints the raw tool result', async () => {
  const { folder, url } = await server(true);
  const result = await harness.command(
    [
      process.execPath,
      script,
      'call',
      'list_charts',
      '{"query":"missing-cli-chart"}',
      '--url',
      url,
      '--folder',
      folder,
      '--json',
      '--era',
      'legacy',
    ],
    root,
  );
  expect(result.status).toBe(0);
  expect(result.stderr).toBe('');
  expect(JSON.parse(result.stdout)).toEqual({
    content: [{ type: 'text', text: 'No charts match "missing-cli-chart".' }],
  });
});
