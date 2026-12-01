import { afterEach, expect, test } from 'bun:test';
import { processHarness, withFreePort } from './process';

const harness = processHarness();
afterEach(harness.cleanup);

test('a child that never becomes ready is killed and its final output accompanies the deadline failure', async () => {
  const folder = await harness.temp();
  let running: ReturnType<typeof harness.start> | undefined;
  const error = await withFreePort(() => {
    running = harness.start(
      [
        process.execPath,
        '-e',
        "console.log('Waiting for startup'); console.error('Startup diagnostic'); setInterval(() => {}, 1000);",
      ],
      folder,
    );
    return running;
  }).catch((error: unknown) => error);
  if (!running) throw new Error('The child was not started.');
  if (!(error instanceof Error)) throw new Error('Expected a readiness failure.', { cause: error });
  expect({
    error: {
      name: error.name,
      message: error.message,
      cause:
        error.cause instanceof Error
          ? { name: error.cause.name, message: error.cause.message }
          : undefined,
    },
    output: running.output(),
    exited: await running.exited,
    signal: running.child.signalCode,
  }).toEqual({
    error: {
      name: 'Error',
      message:
        'Local server did not become ready within five seconds.\nstdout:\nWaiting for startup\nstderr:\nStartup diagnostic\n',
      cause: { name: 'Error', message: 'Local server readiness timed out.' },
    },
    output: { stdout: 'Waiting for startup\n', stderr: 'Startup diagnostic\n' },
    exited: null,
    signal: 'SIGKILL',
  });
}, 10000);
