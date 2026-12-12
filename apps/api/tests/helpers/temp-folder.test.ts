import { expect, onTestFinished, test } from 'bun:test';
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempFolder } from './temp-folder';

/** Runs the preceding lifecycle in its own Bun test, so each parent case also works alone. */
async function completedFolders(count: number, locked = false): Promise<string[]> {
  let stopChild = async () => {};
  onTestFinished(() => stopChild());
  const runner = tempFolder('openstudio-temp-helper-runner-');
  const record = join(runner, 'folders.txt');
  const file = join(runner, 'previous.test.ts');
  const helper = fileURLToPath(new URL('./temp-folder.ts', import.meta.url));
  writeFileSync(
    file,
    `import { test } from 'bun:test';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempFolder } from ${JSON.stringify(helper)};
test('previous test', () => {
  const made = Array.from({ length: ${count} }, () => tempFolder('openstudio-temp-helper-'));
  writeFileSync(${JSON.stringify(record)}, made.join('\\n'));
  for (const folder of made) {
    writeFileSync(join(folder, 'note.txt'), 'kept while the test runs');
    if (${locked}) {
      const nested = join(folder, 'locked');
      mkdirSync(nested);
      writeFileSync(join(nested, 'note.txt'), 'read-only tree');
      chmodSync(nested, 0);
      chmodSync(folder, 0o500);
    }
  }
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
  const made = readFileSync(record, 'utf8').split('\n');
  // A deliberate broken-cleanup check must not leave its owned folders inaccessible.
  onTestFinished(() => {
    for (const folder of made) {
      if (!existsSync(folder)) continue;
      chmodSync(folder, 0o700);
      const nested = join(folder, 'locked');
      if (existsSync(nested)) chmodSync(nested, 0o700);
      rmSync(folder, { recursive: true, force: true });
    }
  });
  expect(exit, out + err).toBe(0);
  return made;
}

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
