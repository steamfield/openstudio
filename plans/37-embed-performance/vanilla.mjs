/** Simulate extra private tsup entry points without changing either checkout. */
import { copyFile, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const entries = [
  'index',
  'static',
  'static-png-entry',
  'sequence/index',
  'story/index',
  'export-gif',
  'graph-3d/index',
];
const mounts = ['mount', 'table-mount', 'map-mount'];

export async function compareVanilla(checkout, measure) {
  const studio = process.cwd();
  const source = resolve(checkout, 'packages/vanilla');
  const { build } = createRequire(resolve(source, 'package.json'))('tsup');
  const installed = await realpath('packages/mount/node_modules/@opendata-ai/openchart-vanilla');
  const scratch = await mkdtemp(resolve(tmpdir(), 'oc-probe-'));
  try {
    for (const mode of ['control', 'split']) {
      const target = resolve(scratch, mode);
      const dist = resolve(target, 'dist');
      const list = mode === 'control' ? entries : entries.concat(mounts);
      process.chdir(source);
      await build({
        config: false,
        silent: true,
        dts: false,
        entry: Object.fromEntries(list.map((name) => [name, resolve(source, 'src', name + '.ts')])),
        format: ['esm'],
        outDir: dist,
        sourcemap: true,
        external: [
          '@opendata-ai/openchart-engine',
          '@opendata-ai/openchart-core',
          'gifenc',
          '@cf-wasm/resvg',
          'fontkit',
          'bidi-js',
          'unicode-properties',
          'buffer',
          'three',
          '3d-force-graph',
          'three-spritetext',
        ],
      });
      process.chdir(studio);
      await symlink(resolve(installed, '../..'), resolve(target, 'node_modules'), 'dir');
      await copyFile(
        resolve(installed, 'dist/simulation-worker.js'),
        resolve(dist, 'simulation-worker.js'),
      );
      await copyFile(resolve(installed, 'package.json'), resolve(target, 'package.json'));
      const alias = ['', '/sequence'].map((suffix) => ({
        find: new RegExp('^@opendata-ai/openchart-vanilla' + suffix + '$'),
        replacement: resolve(dist, '.' + suffix + '/index.js'),
      }));
      await measure(mode, alias);
    }
  } finally {
    process.chdir(studio);
    await rm(scratch, { recursive: true, force: true });
  }
}
