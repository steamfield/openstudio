/** Covers what a spawned local command prints and does at startup: folder label, token link, taken port, unwritable folder, Docker guidance and MCP. */
import { afterEach, expect, test } from 'bun:test';
import { chmod, mkdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { startLines } from '../../src/cli/banner';
import { freePort } from '../helpers/process';
import {
  assetsIn,
  launch,
  launchAvailable,
  listen,
  listeners,
  processes,
  releases,
  temp,
  upstreams,
} from './cli.test-support';

afterEach(async () => {
  for (const release of releases.splice(0)) release();
  for (const child of processes.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = new Promise<void>((done) => child.once('exit', () => done()));
      child.kill('SIGKILL');
      await exit;
    }
  }
  for (const server of listeners.splice(0))
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    );
  for (const server of upstreams.splice(0)) await server.close();
});

test('the token flag prints and opens the folder token link', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  const opened = join(folder, 'opened-url');
  const opener = join(folder, process.platform === 'darwin' ? 'open' : 'xdg-open');
  await writeFile(opener, '#!/bin/sh\nprintf "%s\\n" "$1" > "$TEST_OPENED_URL"\n', {
    mode: 0o755,
  });
  const running = await launchAvailable(folder, assets, {
    token: true,
    open: true,
    env: { PATH: `${folder}:${process.env.PATH}`, TEST_OPENED_URL: opened },
  });
  await running.ready;
  const { port } = running;
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  const url = `http://127.0.0.1:${port}/?token=${token}`;
  expect(running.output()).toEqual({
    stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   ${await realpath(folder)}/charts (0 charts)\nEditor   ${url}\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp --header "Authorization: Bearer ${token}"\nLogs     ${await realpath(folder)}/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
    stderr: '',
  });
  const deadline = Date.now() + 5000;
  let openedUrl: string | undefined;
  while (Date.now() < deadline) {
    try {
      openedUrl = await readFile(opened, 'utf8');
      if (openedUrl) break;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    }
    await delay(100);
  }
  expect(openedUrl).toBe(`${url}\n`);
});

test('a spawned local command prints the folder label and counts valid chart names', async () => {
  const folder = await temp();
  const charts = join(folder, 'charts');
  await mkdir(charts);
  for (const name of [
    'a.studio.json',
    'Z-2.studio.json',
    'bad_name.studio.json',
    `${'a'.repeat(65)}.studio.json`,
    'a.json',
    '.DS_Store',
  ])
    await writeFile(join(charts, name), '{}');
  const assets = await assetsIn(folder);
  // Keep the alias inside another managed folder so cleanup always removes it.
  const aliases = await temp();
  const linked = join(aliases, 'charts-alias');
  await symlink(folder, linked);
  const running = await launchAvailable(linked, assets, {
    env: { OPENSTUDIO_FOLDER_LABEL: 'My charts' },
  });
  await running.ready;
  const { port } = running;
  expect(running.output()).toEqual({
    stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   My charts/charts (2 charts)\nEditor   http://127.0.0.1:${port}/\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp\nLogs     ${await realpath(folder)}/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
    stderr: '',
  });
  expect(await readFile(join(folder, '.openstudio/.gitignore'), 'utf8')).toBe('*');
  const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  expect(html).toBe(
    `<html><head><meta name="openstudio-server" content="{&quot;token&quot;:&quot;${await readFile(join(folder, '.openstudio/token'), 'utf8')}&quot;,&quot;folder&quot;:&quot;My charts&quot;,&quot;version&quot;:&quot;${APP_VERSION}&quot;}"></head><body>Editor</body></html>`,
  );
  const health = await fetch(`http://127.0.0.1:${port}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([
    200,
    { version: APP_VERSION, folder: await realpath(folder), build: 'source' },
  ]);
  const refused = await fetch(`http://127.0.0.1:${port}/`, { headers: { host: 'evil.example' } });
  expect([refused.status, await refused.text()]).toEqual([421, '']);
  running.child.kill('SIGINT');
  expect(await running.exited).toBe(0);
  expect(running.output().stdout).toBe(
    `OpenStudio ${APP_VERSION}, local mode\nCharts   My charts/charts (2 charts)\nEditor   http://127.0.0.1:${port}/\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp\nLogs     ${await realpath(folder)}/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
  );
  expect(
    running
      .output()
      .stderr.trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toEqual([
    {
      level: 'warn',
      time: expect.any(String),
      remoteAddress: '127.0.0.1',
      status: 421,
      msg: 'local request refused',
    },
  ]);
});

test('a taken port prints the exact refusal and exits 1', async () => {
  const folder = await temp();
  const { port } = await listen();
  const running = launch(folder, port, await assetsIn(folder));
  expect(await running.exited).toBe(1);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: `Port ${port} is in use. Stop the other program or pass --port.\n`,
  });
});

test('an unwritable folder prints the exact corrective line and exits 1', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  await chmod(folder, 0o500);
  const running = launch(folder, await freePort(), assets);
  expect(await running.exited).toBe(1);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: `Cannot write to ${folder}. Choose a folder you can write to.\n`,
  });
});

test('unexpected startup failures log the class and stack without their message', async () => {
  const parent = await temp();
  const folder = join(parent, 'private-startup\ncontinued-secret');
  await mkdir(folder);
  await mkdir(join(folder, '.openstudio/library.json'), { recursive: true });
  const running = launch(folder, await freePort(), await assetsIn(folder));
  expect(await running.exited).toBe(1);
  expect(running.output().stdout).toBe('');
  const lines = running
    .output()
    .stderr.trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(lines).toEqual([
    {
      level: 'error',
      time: expect.any(String),
      errorClass: 'Error',
      stack: expect.any(String),
      msg: 'local server failed',
    },
  ]);
  expect(running.output().stderr).not.toContain(folder);
  expect(running.output().stderr).not.toContain('continued-secret');
});

test.each([false, true])(
  'Docker startup prints the host label and mapping guidance (token=%s)',
  async (tokenFlag) => {
    const folder = await temp();
    const running = await launchAvailable(folder, await assetsIn(folder), {
      token: tokenFlag,
      env: { OPENSTUDIO_DOCKER: '1', OPENSTUDIO_FOLDER_LABEL: '/host/Charts' },
    });
    await running.ready;
    const { port } = running;
    const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
    expect(running.output()).toEqual({
      stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   /host/Charts/charts (0 charts)\nEditor   http://127.0.0.1:${port}/${tokenFlag ? `?token=${token} (container port; use the host port you mapped)` : ''}\n${tokenFlag ? `MCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp --header "Authorization: Bearer ${token}"` : 'MCP needs --token in Docker.'}\nLogs     /host/Charts/.openstudio/logs\nThe container listens on all its interfaces. A -p 127.0.0.1:<host-port>:${port} mapping keeps it on this computer. Press Ctrl+C to stop.\n`,
      stderr: '',
    });
  },
);

test.each([undefined, 'secret-token'])('startup advertises MCP and logs (token=%s)', (token) => {
  expect(
    startLines({ version: '1.2.3', folder: '/author', charts: 1, port: 43210, token }),
  ).toEqual([
    'OpenStudio 1.2.3, local mode',
    'Charts   /author/charts (1 chart)',
    `Editor   http://127.0.0.1:43210/${token ? '?token=secret-token' : ''}`,
    'MCP      http://127.0.0.1:43210/mcp',
    `claude mcp add --transport http openstudio http://127.0.0.1:43210/mcp${token ? ' --header "Authorization: Bearer secret-token"' : ''}`,
    'Logs     /author/.openstudio/logs',
    'Only this computer can connect. Press Ctrl+C to stop.',
  ]);
});

test.each([false, true])('Docker exposes MCP only with token (token=%s)', async (tokenFlag) => {
  const folder = await temp();
  const running = await launchAvailable(folder, await assetsIn(folder), {
    token: tokenFlag,
    env: { OPENSTUDIO_DOCKER: '1' },
  });
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  expect(response.status).toBe(tokenFlag ? 200 : 404);
  if (tokenFlag)
    expect((await response.json()).result.tools.map((tool: { name: string }) => tool.name)).toEqual(
      [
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
      ],
    );
  const origin = `http://127.0.0.1:${running.port}`;
  const exchange = tokenFlag
    ? await fetch(`${origin}/?token=${token}`, { redirect: 'manual' })
    : undefined;
  if (exchange) expect(exchange.status).toBe(303);
  const editor = await fetch(`${origin}/`, {
    headers: exchange ? { cookie: exchange.headers.get('set-cookie') ?? '' } : {},
  });
  expect([editor.status, (await editor.text()).includes('Editor')]).toEqual([200, true]);
  expect(running.output().stdout.includes('MCP needs --token in Docker.')).toBe(!tokenFlag);
});

test('a server key stops local startup before a second chart library is opened', async () => {
  const folder = await temp();
  await writeFile(join(folder, 'openstudio.json'), '{"server":"workspace"}');
  const running = launch(folder, await freePort(), await assetsIn(folder));
  await Promise.race([running.exited, running.ready]);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: "This folder's charts live on a server. Update OpenStudio.\n",
  });
  expect(await running.exited).toBe(1);
  expect(await Bun.file(join(folder, '.openstudio/library.json')).exists()).toBe(false);
});

test('a startup warning clears over the local events stream when settings are repaired', async () => {
  const folder = await temp();
  const file = join(folder, 'openstudio.json');
  await writeFile(file, '{');
  const running = await launchAvailable(folder, await assetsIn(folder));
  const { port } = running;
  const base = `http://127.0.0.1:${port}`;
  const headers = {
    'x-openstudio-token': await readFile(join(folder, '.openstudio/token'), 'utf8'),
  };
  expect(running.output()).toEqual({
    stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   ${await realpath(folder)}/charts (0 charts)\nFolder settings: openstudio.json is not valid JSON.\nEditor   ${base}/\nMCP      ${base}/mcp\nclaude mcp add --transport http openstudio ${base}/mcp\nLogs     ${await realpath(folder)}/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
    stderr: '',
  });
  const stream = await fetch(`${base}/_studio/v1/events`, { headers });
  if (!stream.body) throw new Error('Missing events stream');
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    expect(await reader.read()).toEqual({ done: false, value: ': ping\n\n' });
    await writeFile(file, '{"width":650}');
    expect(await reader.read()).toEqual({
      done: false,
      value: 'data: {"type":"folderSettings"}\n\n',
    });
    const response = await fetch(`${base}/_studio/v1/folder-settings`, { headers });
    expect([response.status, await response.json()]).toEqual([
      200,
      { settings: { width: 650 }, theme: null, problem: null },
    ]);
    running.child.kill('SIGTERM');
    expect(await running.exited).toBe(0);
  } finally {
    await reader.cancel();
  }
}, 8000);
