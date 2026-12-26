/** Runs the production entry on a clock that stdin moves, looking for idleness at each step. */
import { createInterface } from 'node:readline';
import { run } from '../../src/main';

const MINUTE_MS = 60_000;
let minutes = 0;
let lookForIdleness: (() => void) | undefined;

createInterface({ input: process.stdin }).on('line', (line) => {
  minutes = Number(line);
  lookForIdleness?.();
  process.stdout.write(`at ${minutes}\n`);
});
await run(undefined, {
  now: () => minutes * MINUTE_MS,
  setInterval(callback, delay) {
    if (delay === MINUTE_MS) lookForIdleness = callback;
    return setInterval(callback, delay);
  },
});
