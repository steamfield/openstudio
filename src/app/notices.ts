/**
 * The app's one notice channel. A notice rides on the current history entry so
 * the library reads it when it mounts, and an event tells a library that is
 * already on screen to read it now.
 */

/** A message for the library notice row, with an optional chart whose deletion Undo restores. */
export interface AppNotice {
  message: string;
  undoChartId?: string;
}

/** The event name a library on screen listens for. */
export const APP_NOTICE_EVENT = 'openstudio:app-notice';

const channel = new EventTarget();

/** The notice saved on the current history entry, or null when there is none. */
export function readAppNotice(): AppNotice | null {
  const state: unknown = history.state;
  if (!state || typeof state !== 'object' || !('message' in state)) return null;
  if (typeof state.message !== 'string') return null;
  const undoChartId =
    'undoChartId' in state && typeof state.undoChartId === 'string' ? state.undoChartId : undefined;
  return { message: state.message, undoChartId };
}

/** Saves `notice` on the current history entry and tells a mounted library to show it. */
export function showAppNotice(notice: AppNotice): void {
  history.replaceState(notice, '');
  channel.dispatchEvent(new Event(APP_NOTICE_EVENT));
}

/** Calls `listener` for each notice posted while subscribed; returns the unsubscribe function. */
export function subscribeAppNotices(listener: () => void): () => void {
  channel.addEventListener(APP_NOTICE_EVENT, listener);
  return () => channel.removeEventListener(APP_NOTICE_EVENT, listener);
}
