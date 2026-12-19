import { afterEach, expect, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { processHarness } from '../helpers/process';

const script = resolve(import.meta.dirname, '../../scripts/check-tag.ts');
const harness = processHarness();
afterEach(harness.cleanup);

async function check(tag?: string, version = '0.1.0') {
  const folder = await harness.temp();
  await mkdir(join(folder, 'apps/example'), { recursive: true });
  await writeFile(
    join(folder, 'package.json'),
    JSON.stringify({ name: 'workspace', version: '0.1.0', workspaces: ['apps/*'] }),
  );
  await writeFile(
    join(folder, 'apps/example/package.json'),
    JSON.stringify({ name: '@openstudio/example', version }),
  );
  return harness.command([process.execPath, script, ...(tag === undefined ? [] : [tag])], folder);
}

test('the release tag agrees with every workspace version', async () => {
  expect(await check('v0.1.0')).toEqual({ status: 0, stdout: '', stderr: '' });
});

test.each(['v0.1.1', '0.1.0', '', undefined])(
  'refuses tag %j with the expected workspace version',
  async (tag) => {
    expect(await check(tag)).toEqual({
      status: 1,
      stdout: '',
      stderr: `Tag ${tag ?? '(missing)'} must equal v0.1.0 (workspace).\n`,
    });
  },
);

test('unknown build options print only corrective usage and exit 1', async () => {
  expect(
    await harness.command(
      [process.execPath, resolve(import.meta.dirname, '../../scripts/build.ts'), '--unknown'],
      await harness.temp(),
    ),
  ).toEqual({ status: 1, stdout: '', stderr: 'Use build [--compile | --all] [--reuse-web].\n' });
});

test('a mismatched workspace version names the package', async () => {
  expect(await check('v0.1.0', '0.2.0')).toEqual({
    status: 1,
    stdout: '',
    stderr: '@openstudio/example (apps/example/package.json) has version 0.2.0; expected 0.1.0.\n',
  });
});
