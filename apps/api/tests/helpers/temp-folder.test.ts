import { expect, onTestFinished, test } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempFolder } from './temp-folder';
import { completedFolders, removeOwnedFolders } from './temp-folder.test-support';

test('a temp folder exists, is empty and sits in the OS temp folder during the test', () => {
  const folder = tempFolder('openstudio-temp-helper-');
  expect(folder.startsWith(join(tmpdir(), 'openstudio-temp-helper-'))).toBe(true);
  writeFileSync(join(folder, 'note.txt'), 'kept while the test runs');
  expect(readFileSync(join(folder, 'note.txt'), 'utf8')).toBe('kept while the test runs');
});

test('the folder and its contents are gone once the test has finished', async () => {
  const made = await completedFolders(1);
  expect(made).toHaveLength(1);
  expect(existsSync(made[0])).toBe(false);
});

test('each call makes its own folder and both are removed', () => {
  const first = tempFolder('openstudio-temp-helper-');
  const second = tempFolder('openstudio-temp-helper-');
  expect(first).not.toBe(second);
  expect(existsSync(first) && existsSync(second)).toBe(true);
});

test('both folders of the previous test are gone', async () => {
  const made = await completedFolders(3);
  expect(made).toHaveLength(3);
  expect(made.slice(1).map((folder) => existsSync(folder))).toEqual([false, false]);
});

test('cleanup restores access to read-only folders before removing their contents', async () => {
  const made = await completedFolders(2, true);
  expect(made.map((folder) => existsSync(folder))).toEqual([false, false]);
});

test('an early parent failure stops its child and removes its recorded read-only folders', async () => {
  let stopChild = async () => {};
  let record: string | undefined;
  onTestFinished(async () => {
    await stopChild();
    if (record && existsSync(record)) {
      removeOwnedFolders(readFileSync(record, 'utf8').split('\n').filter(Boolean));
    }
  });
  const runner = tempFolder('openstudio-temp-parent-probe-');
  record = join(runner, 'folders.txt');
  const file = join(runner, 'parent.test.ts');
  const helper = fileURLToPath(new URL('./temp-folder.test-support.ts', import.meta.url));
  writeFileSync(
    file,
    `import { test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { completedFolders } from ${JSON.stringify(helper)};
test('parent ends before its child', async () => {
  await completedFolders(2, true, {
    holdAfterCreate: true,
    onReady(record) {
      writeFileSync(${JSON.stringify(record)}, readFileSync(record));
      throw new Error('Parent ended after the child created its folders.');
    },
  });
});
`,
  );
  const child = Bun.spawn([process.execPath, 'test', file], {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  stopChild = async () => {
    if (child.exitCode === null) child.kill();
    await child.exited;
  };
  const [exit, out, err] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(exit, out + err).toBe(1);
  expect(err).toContain('Parent ended after the child created its folders.');
  const made = readFileSync(record, 'utf8').split('\n');
  expect(made.map((folder) => existsSync(folder))).toEqual([false, false]);
});

test('an early child failure reports its diagnostic before any folder record exists', async () => {
  await expect(
    completedFolders(1, false, {
      beforeSpawn(file) {
        writeFileSync(
          file,
          `import { test } from 'bun:test';
test('child fails before recording', () => {
  throw new Error('Child failed before recording any folders.');
});
`,
        );
      },
    }),
  ).rejects.toThrow('Child failed before recording any folders.');
});
