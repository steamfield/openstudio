/** Packs the build-time reader into a tarball a site can commit and install by path. */
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import manifest from '../package.json';
import { OPENCHART_VERSION } from '../src/index';

const reader = resolve(import.meta.dirname, '..');
const root = resolve(reader, '../..');

function archiveName(): string {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = git('rev-parse', 'HEAD').slice(0, 7);
  const suffix = git('status', '--porcelain') ? '-dirty' : '';
  return `opendata-ai-openstudio-reader-${manifest.version}-${commit}${suffix}.tgz`;
}

function packageManifest() {
  const { name, version, description, license, type, repository } = manifest;
  return {
    name,
    version,
    description,
    license,
    type,
    repository,
    exports: { '.': { types: './index.d.ts', import: './index.js' } },
    types: './index.d.ts',
    dependencies: { '@opendata-ai/openchart-core': OPENCHART_VERSION },
  };
}

async function stage(folder: string) {
  execFileSync(process.execPath, [
    'build',
    join(reader, 'src/index.ts'),
    '--target=node',
    '--format=esm',
    '--minify',
    '--define',
    `__OPENCHART_VERSION__=${JSON.stringify(OPENCHART_VERSION)}`,
    '--splitting',
    '--chunk-naming=[name].[ext]',
    '--outdir',
    folder,
  ]);
  await copyFile(join(root, 'LICENSE'), join(folder, 'LICENSE'));
  // Holds the map atlases' copyright and permission notice.
  await copyFile(join(root, 'NOTICE'), join(folder, 'NOTICE'));
  await copyFile(join(reader, 'README.md'), join(folder, 'README.md'));
  await copyFile(join(reader, 'public.d.ts'), join(folder, 'index.d.ts'));
  await writeFile(join(folder, 'package.json'), `${JSON.stringify(packageManifest(), null, 2)}\n`);
}

async function pack(output: string) {
  const archive = join(output, archiveName());
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-reader-'));
  try {
    await stage(folder);
    await mkdir(output, { recursive: true });
    execFileSync(process.execPath, ['pm', 'pack', '--filename', archive, '--quiet'], {
      cwd: folder,
    });
    return archive;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const { values } = parseArgs({ options: { out: { type: 'string' } } });
console.log(await pack(resolve(values.out ?? join(reader, 'dist'))));
