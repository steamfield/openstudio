/** A failed child must not prevent cleanup of the live children after it. */
import { afterEach, expect, test } from 'bun:test';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { processHarness } from '../helpers/process';

const harness = processHarness();
const live: ReturnType<typeof harness.start>[] = [];
afterEach(async () => {
  // Also clean up after a deliberately broken harness during the failure check.
  for (const running of live) running.child.kill('SIGKILL');
  for (const running of live.splice(0)) await running.exited;
  await harness.cleanup();
});

test('cleanup reports a failed child after stopping every later child and removing their folder', async () => {
  const folder = await harness.temp();
  const missing = harness.start([join(folder, 'missing-executable')], folder);
  const failed = await missing.exited.catch((error: unknown) => error);
  expect(failed).toMatchObject({ code: 'ENOENT' });
  for (let i = 0; i < 2; i++) {
    const port = await harness.freePort();
    const running = harness.start(
      [
        process.execPath,
        '-e',
        `Bun.serve({ hostname: '127.0.0.1', port: ${port}, fetch: () => new Response('Ready') });
       console.log('Only this computer can connect. Press Ctrl+C to stop.');`,
      ],
      folder,
    );
    live.push(running);
    await running.ready;
    expect(await (await fetch(`http://127.0.0.1:${port}`)).text()).toBe('Ready');
  }
  await expect(harness.cleanup()).rejects.toMatchObject({
    name: 'AggregateError',
    message: 'Release test cleanup failed.',
    errors: [failed],
  });
  expect(live.map((running) => running.child.killed)).toEqual([true, true]);
  expect(await Promise.all(live.map((running) => running.exited))).toEqual([null, null]);
  await expect(readdir(folder)).rejects.toMatchObject({ code: 'ENOENT' });
});
