/**
 * The app's one notice channel. A notice rides on the current history entry so
 * the library reads it when it mounts, and an event tells a library that is
 * already on screen to read it now. A notice that carries a file to download
 * keeps that file in memory, since a history entry cannot hold a large one.
 */

/** A file the notice offers to download. */
export interface AppDownload {
  name: string;
  contents: string;
}

/** A message for the library notice row, with an optional chart whose deletion Undo restores. */
export interface AppNotice {
  message: string;
  undoChartId?: string;
  /** A file held for the notice's "Download project" action. */
  download?: AppDownload;
  /** Unsaved cell contents stay in memory, out of the browser history entry. */
  cellDraft?: string;
}

/** The event name a library on screen listens for. */
export const APP_NOTICE_EVENT = 'openstudio:app-notice';

const channel = new EventTarget();
/** The latest notice posted, with whether a library has shown it yet. Kept so its file survives Back. */
let held: { notice: AppNotice; claimed: boolean } | null = null;

function noticeInHistory(): AppNotice | null {
  const state: unknown = history.state;
  if (!state || typeof state !== 'object' || !('message' in state)) return null;
  if (typeof state.message !== 'string') return null;
  const undoChartId =
    'undoChartId' in state && typeof state.undoChartId === 'string' ? state.undoChartId : undefined;
  return { message: state.message, undoChartId };
}

/** The notice saved on the current history entry, with its held file, or null when there is none. */
export function readAppNotice(): AppNotice | null {
  const notice = noticeInHistory();
  if (notice && held?.notice.message === notice.message)
    return { ...notice, download: held.notice.download, cellDraft: held.notice.cellDraft };
  return notice;
}

/**
 * The notice for the library to show now. A notice posted and not yet shown wins
 * over whatever an older history entry holds, and is saved on this entry so Back
 * returns it; otherwise the current entry's notice, with its file while held.
 */
export function claimAppNotice(): AppNotice | null {
  if (held && !held.claimed) {
    held.claimed = true;
    writeAppNotice(held.notice);
    return held.notice;
  }
  return readAppNotice();
}

/** Saves `notice` on the current history entry, without its file, or clears it with null. */
export function writeAppNotice(notice: AppNotice | null): void {
  history.replaceState(notice && { message: notice.message, undoChartId: notice.undoChartId }, '');
}

/** Saves `notice` and tells a mounted library to show it; the next library to open shows it otherwise, whether or not it has a file. */
export function showAppNotice(notice: AppNotice): void {
  writeAppNotice(notice);
  held = { notice, claimed: false };
  channel.dispatchEvent(new Event(APP_NOTICE_EVENT));
}

/** Calls `listener` for each notice posted while subscribed; returns the unsubscribe function. */
export function subscribeAppNotices(listener: () => void): () => void {
  channel.addEventListener(APP_NOTICE_EVENT, listener);
  return () => channel.removeEventListener(APP_NOTICE_EVENT, listener);
}
