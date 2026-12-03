/** A run-owned build so local workers never rewrite a static server's dist. */
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

export default async function buildLocalAssets() {
  const root = resolve(import.meta.dirname, '../..');
  const runFolder = await mkdtemp(join(tmpdir(), 'openstudio-local-assets-'));
  const assets = join(runFolder, 'web');
  let built = false;
  try {
    await promisify(execFile)('bun', ['x', 'vite', 'build', '--outDir', assets], {
      cwd: join(root, 'apps/web'),
    });
    await promisify(execFile)(
      'node',
      ['packages/embed/scripts/build-embed.mjs', join(assets, 'embed')],
      {
        cwd: root,
      },
    );
    const entry = join(runFolder, 'server/main.js');
    await promisify(execFile)('bun', [
      'build', 'apps/api/src/bin.ts', '--conditions=browser', '--target=bun', '--minify',
      `--outdir=${join(runFolder, 'server')}`, '--entry-naming=main.js',
    ], { cwd: root });
    process.env.OPENSTUDIO_TEST_SERVER = entry;
    process.env.OPENSTUDIO_TEST_ASSETS = assets;
    built = true;
    return async () => {
      delete process.env.OPENSTUDIO_TEST_ASSETS;
      delete process.env.OPENSTUDIO_TEST_SERVER;
      await rm(runFolder, { recursive: true, force: true });
    };
  } finally {
    if (!built) await rm(runFolder, { recursive: true, force: true });
  }
}
