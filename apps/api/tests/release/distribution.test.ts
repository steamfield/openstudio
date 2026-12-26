/** The package and downloaded binary must work outside a checkout. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { chmod, copyFile, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { FONT_FILES } from '@openstudio/fonts';
import { serverTagHtml } from '../../src/assets';
import { processHarness } from '../helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const api = join(root, 'apps/api');
const staging = join(api, 'dist/npm');
const harness = processHarness();
const restoreWeb: (() => Promise<void>)[] = [];
afterEach(async () => {
  try {
    await harness.cleanup();
  } finally {
    for (const restore of restoreWeb.splice(0)) await restore();
  }
});
afterAll(harness.cleanup);

beforeAll(async () => {
  if (process.env.OPENSTUDIO_BINARY) return;
  expect((await harness.command([process.execPath, 'run', 'build'], root)).status).toBe(0);
  const built = await harness.command(
    [process.execPath, 'run', '--cwd', api, 'build', '--', '--compile', '--reuse-web'],
    root,
  );
  expect(built.status).toBe(0);
}, 120_000);

async function files(dir: string): Promise<string[]> {
  const output: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) output.push(...(await files(path)));
    else output.push(path);
  }
  return output;
}

test('default builds replace a stale editor before staging the package', async () => {
  const index = join(root, 'apps/web/dist/index.html');
  const original = await readFile(index, 'utf8');
  restoreWeb.push(() => writeFile(index, original));
  await writeFile(index, '<html><body>Stale editor</body></html>');
  expect(await readFile(index, 'utf8')).toBe('<html><body>Stale editor</body></html>');
  const built = await harness.command([process.execPath, 'run', '--cwd', api, 'build'], root);
  expect(built.status).toBe(0);
  expect([
    await readFile(index, 'utf8'),
    await readFile(join(api, 'dist/web/index.html'), 'utf8'),
    await readFile(join(staging, 'web/index.html'), 'utf8'),
  ]).toEqual([original, original, original]);
}, 120_000);

async function local(command: string[], cwd: string, chartFolder: string) {
  const env = { ...process.env };
  delete env.OPENSTUDIO_ASSETS;
  delete env.OPENSTUDIO_DOCKER;
  delete env.OPENSTUDIO_FOLDER_LABEL;
  const server = await harness.startLocal(
    (port) => [...command, 'local', chartFolder, '--port', String(port), '--no-open'],
    cwd,
    env,
  );
  await server.ready;
  const { port } = server;
  const origin = `http://127.0.0.1:${port}`;
  const health = await fetch(`${origin}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([
    200,
    {
      version: APP_VERSION,
      folder: await realpath(chartFolder),
      build: expect.stringMatching(/^[0-9a-f]{12}$/),
    },
  ]);
  const response = await fetch(origin);
  const html = await response.text();
  const token = await readFile(join(chartFolder, '.openstudio/token'), 'utf8');
  const original = await readFile(join(api, 'dist/web/index.html'), 'utf8');
  expect([response.status, response.headers.get('cache-control'), html]).toEqual([
    200,
    'no-store',
    original.replace(
      '</head>',
      `${serverTagHtml({ token, folder: await realpath(chartFolder), version: APP_VERSION })}</head>`,
    ),
  ]);
  const asset = /src="([^"]*\/assets\/[^"/]+-[^"/]+\.js)"/.exec(html)?.[1];
  expect(asset).toBeDefined();
  if (asset === undefined) throw new Error('Editor HTML has no hashed script');
  const resource = await fetch(new URL(asset, origin));
  expect([
    resource.status,
    resource.headers.get('content-type'),
    new Uint8Array(await resource.arrayBuffer()),
  ]).toEqual([
    200,
    'text/javascript; charset=utf-8',
    new Uint8Array(await readFile(join(api, 'dist/web', asset))),
  ]);
}

test('the packed tarball has only the standalone package and runs through bunx', async () => {
  const folder = await harness.temp();
  const packed = await harness.command(
    ['npm', 'pack', '--json', '--pack-destination', folder],
    staging,
  );
  expect(packed.status).toBe(0);
  const [pack] = JSON.parse(packed.stdout);
  const fontFiles = await files(join(api, 'dist/fonts'));
  expect(fontFiles.map((path) => basename(path).replace(/-[^-]+(?=\.woff2$)/u, '')).sort()).toEqual(
    [...new Set(FONT_FILES.map((face) => face.file))].sort(),
  );
  const expected = [
    'package.json',
    'README.md',
    'main.js',
    ...fontFiles.map((path) => relative(join(api, 'dist'), path)),
    ...(await files(join(api, 'dist/web')).then((paths) =>
      paths.map((path) => relative(join(api, 'dist'), path)),
    )),
  ].sort();
  expect(pack.files.map((file: { path: string }) => file.path).sort()).toEqual(expected);
  const tarball = join(folder, pack.filename);
  const unpacked = await harness.command(['tar', '-xOf', tarball, 'package/package.json'], folder);
  expect(unpacked.status).toBe(0);
  const manifest = JSON.parse(unpacked.stdout);
  expect(Object.keys(manifest).sort()).toEqual([
    'bin',
    'description',
    'engines',
    'files',
    'license',
    'name',
    'repository',
    'version',
  ]);
  expect(manifest).toEqual({
    name: '@opendata-ai/openstudio',
    version: APP_VERSION,
    description: 'Create charts in your browser and save them as local files.',
    license: 'Apache-2.0',
    engines: { bun: '>=1.4.2' },
    repository: {
      type: 'git',
      url: 'git+https://github.com/steamfield/openstudio.git',
      directory: 'apps/api',
    },
    bin: { openstudio: 'main.js' },
    files: ['main.js', 'fonts', 'web', 'README.md'],
  });
  expect(unpacked.stdout).not.toMatch(/workspace:|catalog:/);
  await writeFile(join(folder, 'package.json'), '{"private":true}');
  const installed = await harness.command([process.execPath, 'add', tarball], folder);
  expect(installed.status).toBe(0);
  const version = await harness.command(
    [process.execPath, 'x', '--no-install', 'openstudio', '--version'],
    folder,
  );
  expect(version).toEqual({ status: 0, stdout: `${APP_VERSION}\n`, stderr: '' });
  await local(
    [process.execPath, 'x', '--no-install', 'openstudio'],
    folder,
    join(folder, 'charts folder'),
  );
}, 120_000);

test('the downloaded binary embeds the editor, matches its checksum and runs without a checkout', async () => {
  const target = `openstudio-${process.platform}-${process.arch}`;
  const source = process.env.OPENSTUDIO_BINARY ?? join(api, 'dist', target);
  const sums = await readFile(join(resolve(source, '..'), 'SHA256SUMS'), 'utf8');
  expect(sums.split('\n').filter((line) => line.endsWith(`  ${target}`))).toEqual([
    `${createHash('sha256')
      .update(await readFile(source))
      .digest('hex')}  ${target}`,
  ]);
  const folder = await harness.temp();
  const binary = join(folder, 'openstudio');
  await copyFile(source, binary);
  await chmod(binary, 0o755);
  expect(await harness.command([binary, '--version'], folder)).toEqual({
    status: 0,
    stdout: `${APP_VERSION}\n`,
    stderr: '',
  });
  await local([binary], folder, join(folder, 'charts folder'));
}, 30_000);
