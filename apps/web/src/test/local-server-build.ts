/** Builds the real API once per Vitest server instead of parsing its dependency graph per fixture. */
import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

let pending: Promise<{ local: string; provider: string }> | undefined;

async function buildEntries() {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-vitest-server-'));
  try {
    await promisify(execFile)(
      'bun',
      [
        'build',
        'apps/api/src/main.ts',
        'apps/api/tests/helpers/redirected-provider-main.ts',
        '--conditions=browser',
        '--target=bun',
        '--minify',
        '--entry-naming=[name].js',
        `--outdir=${folder}`,
      ],
      { cwd: resolve(import.meta.dirname, '../../../..') },
    );
    // Commands share this build for the process's lifetime. Every fixture still owns and stops
    // its own API process and folder before the Vitest server exits.
    process.once('exit', () => rmSync(folder, { recursive: true, force: true }));
    return {
      local: join(folder, 'main.js'),
      provider: join(folder, 'redirected-provider-main.js'),
    };
  } catch (cause) {
    await rm(folder, { recursive: true, force: true });
    throw new Error('Could not build the browser fixtures’ API entry points.', { cause });
  }
}

/** The compiled local and provider-redirection entry points, with their bundled font files. */
export function testServerEntries() {
  pending ??= buildEntries();
  return pending;
}
