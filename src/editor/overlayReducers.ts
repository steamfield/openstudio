import type { ActionReducers, EditorNotice } from './state';

/**
 * The editor reducer's cases for export progress, dialogs, notices and the
 * save status. Pure; {@link ActionReducers} gives each its action.
 */

/**
 * The notice a failed save shows: the one already showing when it is the same
 * save failure, so the notice row neither remounts nor announces it again on
 * each edit while storage stays full, and otherwise a new danger notice.
 */
function failedSaveNotice(
  showing: EditorNotice | null,
  message: string,
  kind: 'full' | 'failed',
): EditorNotice {
  if (showing?.source === 'save' && showing.message === message && showing.kind === kind)
    return showing;
  return { tone: 'danger', message, source: 'save', kind };
}

/** Export progress, dialogs, notices and the save status. */
export const overlayReducers = {
  exportFormatChanged: (state, { format }) => ({ ...state, exportFormat: format }),
  exportStarted: (state) => ({ ...state, exporting: true }),
  exportEnded: (state, { message }) => ({
    ...state,
    exporting: false,
    notice: { tone: 'info', message, source: 'export' },
  }),
  dialogOpened: (state, { dialog }) => ({ ...state, dialog }),
  fixPreviewed: (state, { patch }) => ({ ...state, dialog: 'fix', patch }),
  dialogClosed: (state) => ({ ...state, dialog: null, patch: null }),
  noticeShown: (state, { message, tone = 'info' }) => ({
    ...state,
    notice: { tone, message, source: 'command' },
  }),
  noticeDismissed: (state) => ({ ...state, notice: null }),
  saveScheduled: (state) => ({ ...state, saveStatus: 'pending' }),
  saveSucceeded: (state) => ({ ...state, saveStatus: 'saved' }),
  saveConflicted: (state) => ({
    ...state,
    saveStatus: 'conflict',
    notice: {
      tone: 'danger',
      message: 'This chart was changed in another tab.',
      source: 'conflict',
    },
  }),
  saveFailed: (state, { message, kind }) => ({
    ...state,
    saveStatus: 'failed',
    notice: failedSaveNotice(state.notice, message, kind),
  }),
} satisfies Partial<ActionReducers>;
