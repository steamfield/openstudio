/** The editor build check passes a readable index.html and refuses anything else with one line. */
import { expect, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { UsageError } from '../../src/cli/args';
import { checkAssets } from '../../src/cli/check-assets';
import { tempFolder } from '../helpers/temp-folder';

async function temp() {
  const folder = tempFolder('openstudio-check-assets-');
  return folder;
}

/** What `checkAssets` did for `path`: resolved, or refused with this message and a kept cause. */
function outcomeFor(path: string) {
  return checkAssets(path).then(
    () => 'ready',
    (error: unknown) => {
      if (!(error instanceof UsageError)) throw error;
      return { message: error.message, hasCause: error.cause instanceof Error };
    },
  );
}

const refusal = (path: string) => ({
  message: `Editor files not found at ${path}. Run bun run build or set OPENSTUDIO_ASSETS.`,
  hasCause: true,
});

test('a build folder with a readable index.html is ready', async () => {
  const assets = await temp();
  await writeFile(join(assets, 'index.html'), '<html></html>');
  expect(await outcomeFor(assets)).toBe('ready');
});

test('a missing build folder is refused with the corrective line', async () => {
  const assets = join(await temp(), 'missing-assets');
  expect(await outcomeFor(assets)).toEqual(refusal(assets));
});

test('a build folder without index.html is refused', async () => {
  const assets = await temp();
  await mkdir(join(assets, 'assets'));
  expect(await outcomeFor(assets)).toEqual(refusal(assets));
});

test('an index.html the server cannot read is refused', async () => {
  const assets = await temp();
  await writeFile(join(assets, 'index.html'), '<html></html>', { mode: 0o000 });
  expect(await outcomeFor(assets)).toEqual(refusal(assets));
});
