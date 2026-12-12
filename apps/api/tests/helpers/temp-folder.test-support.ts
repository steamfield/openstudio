/** Real child Bun tests for independently checking temp-folder lifecycle cleanup. */
import { expect, onTestFinished } from 'bun:test';
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempFolder } from './temp-folder';

/** Removes only folders a child explicitly recorded, including its locked test tree. */
export function removeOwnedFolders(folders: readonly string[]): void {
  for (const folder of folders) {
    if (!existsSync(folder)) continue;
    chmodSync(folder, 0o700);
    const nested = join(folder, 'locked');
    if (existsSync(nested)) chmodSync(nested, 0o700);
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Runs the preceding lifecycle in its own Bun test, so each parent case also works alone. */
export async function completedFolders(
  count: number,
  locked = false,
  probe: {
    holdAfterCreate?: boolean;
    onReady?: (record: string) => void;
    beforeSpawn?: (file: string) => void;
  } = {},
): Promise<string[]> {
  let stopChild = async () => {};
  let record: string | undefined;
  // Bun runs these hooks FIFO: stop the child and read its record before runner is removed.
  onTestFinished(async () => {
    await stopChild();
    if (record && existsSync(record)) {
      removeOwnedFolders(readFileSync(record, 'utf8').split('\n').filter(Boolean));
    }
  });
  const runner = tempFolder('openstudio-temp-helper-runner-');
  record = join(runner, 'folders.txt');
  const file = join(runner, 'previous.test.ts');
  const helper = fileURLToPath(new URL('./temp-folder.ts', import.meta.url));
  writeFileSync(
    file,
    `import { test } from 'bun:test';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempFolder } from ${JSON.stringify(helper)};
test('previous test', async () => {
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
  process.send?.('created');
  if (${probe.holdAfterCreate ?? false}) {
    process.on('message', () => {});
    await new Promise(() => {});
  }
});
`,
  );
  probe.beforeSpawn?.(file);
  const ready = Promise.withResolvers<void>();
  const child = Bun.spawn([process.execPath, 'test', file], {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    ipc(message) {
      if (message === 'created') ready.resolve();
    },
  });
  stopChild = async () => {
    if (child.exitCode === null) child.kill();
    await child.exited;
  };
  if (probe.onReady) {
    await Promise.race([
      ready.promise,
      child.exited.then(() => {
        throw new Error('Child exited before creating its folders.');
      }),
    ]);
    probe.onReady(record);
  }
  const [exit, out, err] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  const made = existsSync(record) ? readFileSync(record, 'utf8').split('\n').filter(Boolean) : [];
  expect(exit, out + err).toBe(0);
  return made;
}
