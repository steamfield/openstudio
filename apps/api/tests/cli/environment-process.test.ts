/** The real CLI starts from secret files, refuses bad ones and warns about unread settings. */
import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { processHarness } from '../helpers/process';

const harness = processHarness();
afterEach(harness.cleanup);
const API = resolve(import.meta.dirname, '../..');
const SECRET = 'a-mounted-secret-with-at-least-32-characters';

/** Creates a chart folder and an environment holding only the given OpenStudio settings. */
async function fixture(settings: Record<string, string>) {
  const root = await realpath(await harness.temp());
  const folder = join(root, 'charts-folder');
  const assets = join(root, 'assets');
  await mkdir(folder);
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith('OPENSTUDIO_'));
  const env = { ...Object.fromEntries(inherited), OPENSTUDIO_ASSETS: assets, ...settings };
  return { root, folder, env };
}

/** Builds the command for a local server on the given port. */
function localCommand(folder: string, port: number, ...options: string[]): string[] {
  return [
    process.execPath,
    'src/main.ts',
    'local',
    folder,
    '--port',
    String(port),
    '--no-open',
    ...options,
  ];
}

/** Returns stderr without log records, such as the disk warning a nearly full host adds. */
function printedErrors(stderr: string): string[] {
  return stderr.split('\n').filter((line) => line !== '' && !line.startsWith('{'));
}

test('accounts mode starts with its secret read from a file', async () => {
  const { root, folder, env } = await fixture({ OPENSTUDIO_ACCOUNTS: '1' });
  const secretPath = join(root, 'secret');
  await writeFile(secretPath, `${SECRET}\n`);
  const server = await harness.startLocal(
    (port) => localCommand(folder, port, '--public-url', `http://127.0.0.1:${port}`),
    API,
    { ...env, OPENSTUDIO_SECRET_FILE: secretPath },
  );
  expect(server.output().stdout.split('\n')[0]).toBe(`OpenStudio ${APP_VERSION}, accounts mode`);
  server.child.kill('SIGTERM');
  expect(await server.exited).toBe(0);
  expect(printedErrors(server.output().stderr)).toEqual([]);
});

test('an unreadable secret file stops the start before the folder is touched', async () => {
  const { root, folder, env } = await fixture({ OPENSTUDIO_ACCOUNTS: '1' });
  const missing = join(root, 'missing');
  expect(
    await harness.command(
      localCommand(folder, 6170, '--public-url', 'http://127.0.0.1:6170'),
      API,
      { ...env, OPENSTUDIO_SECRET_FILE: missing },
    ),
  ).toEqual({
    status: 1,
    stdout: '',
    stderr: `Could not read OPENSTUDIO_SECRET_FILE at ${missing}.\n`,
  });
  expect(existsSync(join(folder, '.openstudio'))).toBe(false);
});

test('misspelled settings are named in one warning and the server still starts', async () => {
  const { folder, env } = await fixture({
    OPENSTUDIO_TRUST_PROXI: '1',
    OPENSTUDIO_ACCOUNT: '1',
    OPENSTUDIO_PORT: '',
  });
  const server = await harness.startLocal((port) => localCommand(folder, port), API, env);
  const health = await fetch(`http://127.0.0.1:${server.port}/_studio/v1/health`);
  expect({ status: health.status, body: await health.json() }).toEqual({
    status: 200,
    body: { version: APP_VERSION },
  });
  server.child.kill('SIGTERM');
  expect(await server.exited).toBe(0);
  expect(printedErrors(server.output().stderr)).toEqual([
    `OpenStudio ${APP_VERSION} doesn't read OPENSTUDIO_ACCOUNT, OPENSTUDIO_TRUST_PROXI. Check the spelling and the version.`,
  ]);
});

test('a backup needs no secret, so an unreadable secret file does not stop it', async () => {
  const { root, folder, env } = await fixture({});
  const backup = await harness.command([process.execPath, 'src/main.ts', 'backup', folder], API, {
    ...env,
    OPENSTUDIO_SECRET_FILE: join(root, 'missing'),
  });
  expect({ status: backup.status, stderr: backup.stderr }).toEqual({ status: 0, stderr: '' });
  expect(existsSync(join(folder, 'backups'))).toBe(true);
});
