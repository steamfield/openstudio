import { lstatSync, watch } from 'node:fs';
import { join } from 'node:path';

/** Watches the parent too: a watcher on an unlinked directory cannot follow its replacement. */
export function watchCharts(
  folder: string,
  onChange: (fileName: string) => void,
  options: { onError: (error: unknown) => void; onRearm: () => void },
): { close(): void } {
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const directory = join(folder, 'charts');
  let watcher: ReturnType<typeof watch> | undefined;
  let parent: ReturnType<typeof watch> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let identity: string | undefined;
  let closed = false;
  let attempts = 0;
  let started = false;

  const changed = (name: string) => {
    if (closed) return;
    clearTimeout(pending.get(name));
    pending.set(
      name,
      setTimeout(() => {
        pending.delete(name);
        if (!closed) onChange(name);
      }, 40),
    );
  };
  const schedule = () => {
    if (closed || retry) return;
    retry = setTimeout(
      () => {
        retry = undefined;
        arm();
      },
      Math.min(100 * 2 ** Math.min(attempts++, 5), 2000),
    );
  };
  const failed = (error: unknown) => {
    options.onError(error);
    schedule();
  };
  const ensureParent = () => {
    if (parent) return;
    parent = watch(folder, (_event, name) => {
      if (name === null || name === 'charts') schedule();
    });
    parent.on('error', (error) => {
      parent?.close();
      parent = undefined;
      failed(error);
    });
  };
  const arm = () => {
    if (closed) return;
    const rearmingParent = !parent && started;
    try {
      ensureParent();
      const stat = lstatSync(directory);
      const current = `${stat.dev}:${stat.ino}`;
      if (watcher && identity === current) {
        if (rearmingParent) options.onRearm();
        attempts = 0;
        return;
      }
      watcher?.close();
      watcher = watch(directory, (_event, name) => changed(name ?? ''));
      identity = current;
      watcher.on('error', (error) => {
        watcher?.close();
        watcher = undefined;
        identity = undefined;
        failed(error);
      });
      if (started || attempts > 0) {
        options.onRearm();
        changed('');
      }
      started = true;
      attempts = 0;
    } catch (error) {
      watcher?.close();
      watcher = undefined;
      identity = undefined;
      failed(error);
    }
  };
  arm();
  return {
    close() {
      closed = true;
      watcher?.close();
      parent?.close();
      clearTimeout(retry);
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    },
  };
}
