/** Decides when nobody uses a server any more, and stops one that an agent started. */

const MINUTE_MS = 60_000;
/** Attached commands beat once a minute, so one this quiet has gone. */
const ATTACHED_MS = 3 * MINUTE_MS;
const IDLE_MS = 30 * MINUTE_MS;

/** What keeps a server in use: open editor tabs, requests and attached commands. */
export interface Activity {
  /** An editor or agent asked the server for something. */
  requested(): void;
  /** An editor's event stream opened. Call the returned function when it closes. */
  streamOpened(): () => void;
  /** An attached command said it is still there. */
  beat(): void;
  /** How long nothing has used the server, in milliseconds. Zero while a stream is open. */
  idleMs(): number;
}

/** Tracks a server's use from now on. */
export function createActivity(now: () => number): Activity {
  let openStreams = 0;
  let lastUsed = now();
  let attachedUntil = Number.NEGATIVE_INFINITY;
  return {
    requested() {
      lastUsed = now();
    },
    streamOpened() {
      openStreams++;
      return () => {
        openStreams--;
        lastUsed = now();
      };
    },
    beat() {
      attachedUntil = now() + ATTACHED_MS;
    },
    idleMs() {
      return openStreams > 0 ? 0 : Math.max(0, now() - Math.max(lastUsed, attachedUntil));
    },
  };
}

/** Looks once a minute, and stops a server that nobody has used for thirty minutes. */
export function stopWhenIdle(
  activity: Pick<Activity, 'idleMs'>,
  server: {
    setInterval(callback: () => void, delay: number): ReturnType<typeof setInterval>;
    stop(): void;
  },
): ReturnType<typeof setInterval> {
  const timer = server.setInterval(() => {
    if (activity.idleMs() >= IDLE_MS) server.stop();
  }, MINUTE_MS);
  timer.unref();
  return timer;
}
