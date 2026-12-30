import { lstatSync, watch } from 'node:fs';
import { join } from 'node:path';
import { CATALOGUE_FILE } from './projects';

/** Watches the parent too: a watcher on an unlinked directory cannot follow its replacement. */
export function watchCharts(
  folder: string,
  onChange: (fileName: string) => void,
  options: { onError: (error: unknown) => void; onRearm: () => void; onFolderGone: () => void },
): { close(): void; reportError(error: unknown): void } {
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const directory = join(folder, 'charts');
  let watcher: ReturnType<typeof watch> | undefined;
  let metadata: ReturnType<typeof watch> | undefined;
  let parent: ReturnType<typeof watch> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let identity: string | undefined;
  let closed = false;
  let attempts = 0;
  let started = false;
  let outage = false;
  let folderCheck: ReturnType<typeof setInterval> | undefined;
  let missingSince: number | undefined;
  const folderGrace = 2000;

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
    try {
      if (!checkFolder()) {
        schedule();
        return;
      }
    } catch (cause) {
      error = cause;
    }
    if (!outage) options.onError(error);
    outage = true;
    schedule();
  };
  const ensureParent = () => {
    if (parent) return;
    parent = watch(folder, (event, name) => {
      // Renaming the served folder can invalidate its charts watcher too.
      if (name === null || name === 'charts' || event === 'rename') schedule();
    });
    parent.on('error', (error) => {
      parent?.close();
      parent = undefined;
      failed(error);
    });
  };
  const ensureMetadata = () => {
    if (metadata) return;
    const directory = join(folder, '.openstudio');
    if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) return;
    metadata = watch(directory, (_event, name) => {
      if (name === null || name === 'projects.json') changed(CATALOGUE_FILE);
      if (name === '.openstudio') {
        metadata?.close();
        metadata = undefined;
        schedule();
      }
    });
    metadata.on('error', (error) => {
      metadata?.close();
      metadata = undefined;
      failed(error);
    });
  };
  const arm = () => {
    if (closed) return;
    const rearmingParent = !parent && started;
    try {
      ensureParent();
      ensureMetadata();
      const stat = lstatSync(directory, { bigint: true });
      missingSince = undefined;
      // ext4 gives a recreated directory its old inode number; its birth time still differs.
      const current = `${stat.dev}:${stat.ino}:${stat.birthtimeNs}`;
      if (watcher && identity === current) {
        if (rearmingParent || outage) options.onRearm();
        outage = false;
        attempts = 0;
        return;
      }
      watcher?.close();
      watcher = watch(directory, (_event, name) => {
        // Bun on Linux can drop the parent's event; the directory still reports its own removal.
        if (name === 'charts') schedule();
        changed(name ?? '');
      });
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
      outage = false;
      started = true;
      attempts = 0;
    } catch (error) {
      watcher?.close();
      watcher = undefined;
      identity = undefined;
      failed(error);
    }
  };
  function checkFolder(): boolean {
    try {
      lstatSync(folder);
      missingSince = undefined;
      return true;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
      const now = Date.now();
      if (missingSince === undefined) missingSince = now;
      else if (now - missingSince >= folderGrace) {
        close();
        options.onFolderGone();
      }
      return false;
    }
  }
  function close() {
    closed = true;
    metadata?.close();
    watcher?.close();
    parent?.close();
    clearTimeout(retry);
    clearInterval(folderCheck);
    for (const timer of pending.values()) clearTimeout(timer);
    pending.clear();
  }
  // Unlink notifications can disappear with the watched folder itself. Checking more often than
  // the grace period keeps a timer that fires a millisecond early from costing a whole period.
  folderCheck = setInterval(() => {
    try {
      checkFolder();
    } catch (error) {
      failed(error);
    }
  }, folderGrace / 2);
  folderCheck.unref();
  arm();
  return { close, reportError: failed };
}
