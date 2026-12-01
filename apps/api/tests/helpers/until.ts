// Atomics uses elapsed time even when a test holds the application's timer clock.
const pollClock = new Int32Array(new SharedArrayBuffer(4));

/** Polls a condition without occupying a worker between checks. */
export async function until(
  description: string,
  condition: () => boolean | Promise<boolean>,
): Promise<void> {
  for (let poll = 0; poll < 500; poll++) {
    if (await condition()) return;
    await Atomics.waitAsync(pollClock, 0, 0, 10).value;
  }
  throw new Error(`Timed out waiting for ${description}`);
}
