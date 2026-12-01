/** Reducer cases for export progress, dialogs, the cell the Data grid reveals, notices and save status. */

import { storeWords } from '../../charts/store-words';
import { selectSaveIsFailing } from './selectors';
import type { ActionReducers, EditorNotice, EditorState, SaveFailureKind } from './state';

/**
 * The notice a failed save shows: the one already showing when it is the same
 * save failure, so the notice row neither remounts nor announces it again on
 * each edit while storage stays full, and otherwise a new danger notice.
 */
function failedSaveNotice(
  showing: EditorNotice | null,
  message: string,
  kind: SaveFailureKind,
): EditorNotice {
  if (showing?.source === 'save' && showing.message === message && showing.kind === kind)
    return showing;
  return { tone: 'danger', message, source: 'save', kind };
}

function exportOutcome(
  state: EditorState,
  message: string,
  tone: EditorNotice['tone'],
): EditorState {
  const keepsNotice =
    state.notice?.source === 'conflict' ||
    (state.notice?.source === 'save' && selectSaveIsFailing(state));
  return {
    ...state,
    exporting: false,
    notice: keepsNotice ? state.notice : { tone, message, source: 'export' },
  };
}

/** Export progress, dialogs, the revealed Data cell, notices and the save status. */
export const overlayReducers = {
  imageOptionsChanged: (state, { options }) => ({ ...state, imageOptions: options }),
  exportStarted: (state) => ({ ...state, exporting: true }),
  exportStopped: (state) => ({ ...state, exporting: false }),
  exportEnded: (state, { message }) => exportOutcome(state, message, 'info'),
  exportFailed: (state, { message }) => exportOutcome(state, message, 'danger'),
  dialogOpened: (state, { dialog, importDraft = null }) => ({
    ...state,
    dialog,
    importDraft: dialog === 'import' ? importDraft : null,
  }),
  fixPreviewed: (state, { patch }) => ({ ...state, dialog: 'fix', patch }),
  dialogClosed: (state) => ({ ...state, dialog: null, importDraft: null, patch: null }),
  dataCellRevealed: (state, { cell }) => ({ ...state, revealedCell: cell }),
  dataCellRevealHandled: (state) => ({ ...state, revealedCell: null }),
  noticeShown: (state, { message, tone = 'info', repeats }) => ({
    ...state,
    notice: { tone, message, source: 'command', ...(repeats && { repeats }) },
  }),
  noticeDismissed: (state) => ({ ...state, notice: null }),
  saveScheduled: (state) =>
    state.saveStatus === 'conflict' ? state : { ...state, saveStatus: 'pending' },
  saveSucceeded: (state) => ({
    ...state,
    saveStatus: 'saved',
    saveFailureKind: null,
    unsavedSince: null,
    notice: state.notice?.source === 'conflict' ? null : state.notice,
  }),
  saveConflicted: (state, { location }) => ({
    ...state,
    saveStatus: 'conflict',
    saveFailureKind: null,
    notice: { tone: 'danger', message: storeWords(location).conflict, source: 'conflict' },
  }),
  saveStopped: (state) => ({
    ...state,
    storeStopped: true,
    saveStatus: 'failed',
    saveFailureKind: 'failed',
    notice: state.notice?.source === 'save' ? null : state.notice,
  }),
  saveFailed: (state, { message, kind }) => ({
    ...state,
    saveStatus: 'failed',
    saveFailureKind: kind,
    notice: failedSaveNotice(state.notice, message, kind),
  }),
  chartLockLost: (state) => ({ ...state, access: 'viewer' }),
  chartLockGained: (state) => ({ ...state, access: 'owner' }),
} satisfies Partial<ActionReducers>;
