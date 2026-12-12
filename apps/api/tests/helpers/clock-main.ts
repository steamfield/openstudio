/** Runs the production entry point with a movable clock and an explicitly stepped daily timer. */
import { createInterface } from 'node:readline';
import { run } from '../../src/main';

let time = Number(process.env.OPENSTUDIO_TEST_TIME);
let daily: (() => void) | undefined;
if (process.argv[2] === 'local')
  createInterface({ input: process.stdin }).on('line', (line) => {
    time = Number(line);
    if (!daily) throw new Error('The server did not schedule its daily maintenance.');
    daily();
  });
await run(undefined, {
  now: () => time,
  setInterval(callback, delay) {
    daily = callback;
    return setInterval(callback, delay);
  },
});
