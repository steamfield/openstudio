/** Reducer cases for export progress, dialogs, the cell the Data grid reveals, notices and save status. */

import { imageSize } from '@openstudio/core/export-options';
import { conflictTitle } from '../../charts/store-words';
import { selectSaveIsFailing } from './selectors';
import {
  type ActionReducers,
  type EditorNotice,
  type EditorState,
  PREVIEW_WIDTH_RANGE,
  type SaveFailureKind,
} from './state';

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
  // A newly chosen image width also sizes the preview, so the author sees what will export,
  // when the preview can take that width.
  imageOptionsChanged: (state, { options }) => {
    const { width } = imageSize(options);
    const resized = JSON.stringify(options.size) !== JSON.stringify(state.imageOptions.size);
    const fits =
      width !== undefined && width >= PREVIEW_WIDTH_RANGE.min && width <= PREVIEW_WIDTH_RANGE.max;
    return { ...state, imageOptions: options, width: resized && fits ? width : state.width };
  },
  exportStarted: (state) => ({ ...state, exporting: true }),
  exportStopped: (state) => ({ ...state, exporting: false }),
  exportEnded: (state, { message }) => exportOutcome(state, message, 'info'),
  dialogOpened: (state, { dialog, importDraft = null }) => ({
    ...state,
    dialog,
    importDraft: dialog === 'import' ? importDraft : null,
  }),
  fixPreviewed: (state, { patch }) => ({ ...state, dialog: 'fix', patch }),
  dialogClosed: (state) => ({ ...state, dialog: null, importDraft: null, patch: null }),
  dataCellRevealed: (state, { cell }) => ({ ...state, revealedCell: cell }),
  dataCellRevealHandled: (state) => ({ ...state, revealedCell: null }),
  noticeShown: (
    state,
    { message, tone, body, details, refusal, actions, repeats, socialLoss },
  ) => ({
    ...state,
    notice: {
      tone,
      message,
      source: 'command',
      ...(body !== undefined && { body }),
      ...(details && { details }),
      ...(refusal && { refusal }),
      ...(actions && { actions }),
      ...(repeats && { repeats }),
      ...(socialLoss && { socialLoss }),
    },
  }),
  cellDraftKept: (state, { message, body }) => ({
    ...state,
    cellDraftNotice: {
      message: state.cellDraftNotice ? `${state.cellDraftNotice.message} ${message}` : message,
      body,
    },
  }),
  cellDraftDismissed: (state) => ({ ...state, cellDraftNotice: null }),
  noticeDismissed: (state) => ({ ...state, notice: null }),
  saveScheduled: (state) =>
    state.saveStatus === 'conflict' ? state : { ...state, saveStatus: 'pending' },
  saveSucceeded: (state) => ({
    ...state,
    saveStatus: 'saved',
    conflictRevision: null,
    saveFailureKind: null,
    unsavedSince: null,
    notice:
      state.notice?.source === 'conflict' ||
      (state.notice?.source === 'save' && state.notice.kind !== 'full')
        ? null
        : state.notice,
  }),
  saveConflicted: (state, { location, current }) => ({
    ...state,
    saveStatus: 'conflict',
    conflictRevision: current.revision,
    saveFailureKind: null,
    notice: { tone: 'danger', message: conflictTitle(location, current), source: 'conflict' },
  }),
  saveStopped: (state, { signedOut }) => ({
    ...state,
    storeStopped: true,
    signedOut,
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
