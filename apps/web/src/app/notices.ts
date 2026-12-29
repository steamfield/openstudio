/**
 * The app's one notice channel. A notice rides on the current history entry so
 * the library reads it when it mounts, and an event tells a library that is
 * already on screen to read it now. A notice that carries a file to download
 * keeps that file in memory, since a history entry cannot hold a large one, and
 * a reload asks first while the file is held.
 */

import { guardUnload } from './unload';

/** A file the notice offers to download. */
export interface AppDownload {
  chartId?: string;
  name: string;
  contents: string;
}

/** A message for the library notice row, with an optional chart whose deletion Undo restores. */
export interface AppNotice {
  message: string;
  undoChartId?: string;
  /** The editor deleted this chart after a refused save and already explained the loss. */
  deletedUnsaved?: boolean;
  /** A file held for the notice's "Download project" action. */
  download?: AppDownload;
}

/** The event name a library on screen listens for. */
export const APP_NOTICE_EVENT = 'openstudio:app-notice';

const channel = new EventTarget();
let pending: AppNotice | null = null;
// A later open error or deletion can replace the history message without dismissing a file.
let recovery: {
  message: string;
  download: AppDownload;
  release: () => void;
} | null = null;

/** The message on this history entry. A project file only lives in this tab. */
export function readAppNotice(): AppNotice | null {
  const state: unknown = history.state;
  if (!state || typeof state !== 'object' || !('message' in state)) return null;
  if (typeof state.message !== 'string') return null;
  const undoChartId =
    'undoChartId' in state && typeof state.undoChartId === 'string' ? state.undoChartId : undefined;
  const deletedUnsaved = 'deletedUnsaved' in state && state.deletedUnsaved === true;
  return { message: state.message, undoChartId, deletedUnsaved };
}

// Earlier builds stored only the sentence on the history entry, even after the file was lost.
function isSaveWarning(notice: AppNotice): boolean {
  return !notice.undoChartId && notice.message.startsWith('Your latest edits to ');
}

/** Includes the current recovery action even when Back returned to a different notice. */
export function withRecovery(notice: AppNotice | null): AppNotice | null {
  if (!recovery) return notice;
  const { message, download } = recovery;
  if (!notice || notice.message === message) return { message, download };
  if (notice.deletedUnsaved && notice.undoChartId === download.chartId)
    return { ...notice, download };
  return { ...notice, message: `${notice.message} ${message}`, download };
}

/** Carries a notice posted elsewhere to the next library history entry. */
export function claimAppNotice(): AppNotice | null {
  if (pending) {
    writeAppNotice(pending);
    pending = null;
  }
  return readAppNotice();
}

/** Saves only the message and Undo target in history. */
export function writeAppNotice(notice: AppNotice | null): void {
  history.replaceState(
    notice && {
      message: notice.message,
      undoChartId: notice.undoChartId,
      ...(notice.deletedUnsaved && { deletedUnsaved: true }),
    },
    '',
  );
}

/** Explicit dismissal releases the guarded file as well as the visible message. */
export function dismissAppNotice(): void {
  pending = null;
  recovery?.release();
  recovery = null;
  writeAppNotice(null);
}

/** Posts a notice to this or the next library, retaining any concurrent message alongside a file. */
export function showAppNotice(notice: AppNotice, alongside?: AppNotice): void {
  if (notice.download) {
    recovery?.release();
    recovery = {
      message: notice.message,
      download: notice.download,
      release: guardUnload(() => true),
    };
  }
  pending = alongside && !isSaveWarning(alongside) ? alongside : notice;
  writeAppNotice(pending);
  channel.dispatchEvent(new Event(APP_NOTICE_EVENT));
}

/** Calls `listener` for each notice posted while subscribed; returns the unsubscribe function. */
export function subscribeAppNotices(listener: () => void): () => void {
  channel.addEventListener(APP_NOTICE_EVENT, listener);
  return () => channel.removeEventListener(APP_NOTICE_EVENT, listener);
}
