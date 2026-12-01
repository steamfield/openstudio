/** A run-owned build so local workers never rewrite a static server's dist. */
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

export default async function buildLocalAssets() {
  const root = resolve(import.meta.dirname, '../..');
  const assets = await mkdtemp(join(tmpdir(), 'openstudio-local-assets-'));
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
    process.env.OPENSTUDIO_TEST_ASSETS = assets;
    built = true;
    return async () => {
      delete process.env.OPENSTUDIO_TEST_ASSETS;
      await rm(assets, { recursive: true, force: true });
    };
  } finally {
    if (!built) await rm(assets, { recursive: true, force: true });
  }
}
