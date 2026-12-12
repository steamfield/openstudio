import { afterEach, expect, test } from 'bun:test';
import { createServer, type Server } from 'node:net';
import { processHarness, withFreePort } from './process';

const harness = processHarness();
const listeners: Server[] = [];
afterEach(async () => {
  await harness.cleanup();
  for (const server of listeners.splice(0))
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    );
});

/** A port another program already holds until the test ends. */
async function occupiedPort(): Promise<number> {
  const server = createServer();
  listeners.push(server);
  await new Promise<void>((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected a TCP port');
  return address.port;
}

// Stands in for `openstudio local`: binds PORT and prints the CLI's ready line, or its exact
// taken-port refusal, or REFUSAL for any other startup failure, then exits 1.
const LISTENER = `
const port = Number(process.env.PORT);
require('node:net')
  .createServer()
  .once('error', (error) => {
    process.stderr.write(error.code === 'EADDRINUSE' && !process.env.REFUSAL
      ? 'Port ' + port + ' is in use. Stop the other program or pass --port.\\n'
      : process.env.REFUSAL + '\\n');
    process.exitCode = 1;
  })
  .listen(port, '127.0.0.1', () => process.stdout.write('Press Ctrl+C to stop.\\n'));
`;

/** Starts the stand-in listener on `port`, recording each attempt. */
function listenerOn(port: number, attempts: ReturnType<typeof harness.start>[], refusal = '') {
  const running = harness.start([process.execPath, '-e', LISTENER], process.cwd(), {
    ...process.env,
    PORT: String(port),
    REFUSAL: refusal,
  });
  attempts.push(running);
  return running;
}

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

test('a first port taken before spawn is retried on another port that the returned command holds', async () => {
  const occupied = await occupiedPort();
  const attempts: ReturnType<typeof harness.start>[] = [];
  const running = await withFreePort((port) => listenerOn(port, attempts), occupied);
  const [refused] = attempts;
  expect({
    attempts: attempts.length,
    refused: { status: await refused.exited, output: refused.output() },
    portChanged: running.port !== occupied,
    returned: running === attempts[1],
    output: running.output(),
  }).toEqual({
    attempts: 2,
    refused: {
      status: 1,
      output: {
        stdout: '',
        stderr: `Port ${occupied} is in use. Stop the other program or pass --port.\n`,
      },
    },
    portChanged: true,
    returned: true,
    output: { stdout: 'Press Ctrl+C to stop.\n', stderr: '' },
  });
});

test('a command that exits with any other refusal is not retried', async () => {
  const occupied = await occupiedPort();
  const attempts: ReturnType<typeof harness.start>[] = [];
  const refusal = 'Cannot write to /charts. Choose a folder you can write to.';
  const error = await withFreePort((port) => listenerOn(port, attempts, refusal), occupied).catch(
    (failure: unknown) => failure,
  );
  expect({
    attempts: attempts.length,
    error: error instanceof Error ? error.message : error,
  }).toEqual({
    attempts: 1,
    error: `Command exited before readiness: ${refusal}\n`,
  });
});
