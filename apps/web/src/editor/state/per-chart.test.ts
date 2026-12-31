/** Checks every editor field when a chart opens or its data is imported. */
import { expect, it } from 'vitest';
import { diagnostic, patch, titled } from '../../test/fixtures/editor-state-fixtures';
import { type EditorAction, type EditorState, editorReducer, initialEditorState } from './state';

const before = titled('Before');
const after = titled('After');
const dirty = {
  social: { enabled: true, activeId: 'test', scope: 'global', checkedIds: ['test'], proof: true },
  history: {
    past: [{ project: before, label: 'Rename' }],
    present: after,
    future: [{ project: before, label: 'Rename' }],
  },
  assistantUnreadable: true,
  assistant: { sendRows: true, transcript: { entries: [{ role: 'you', id: '1', text: 'Hi' }] } },
  findDataRequest: {
    question: 'Compare rents',
    dataset: 'hud/rents',
    summary: {
      ref: 'hud/rents',
      provider: 'hud',
      slug: 'rents',
      name: 'Rents',
      pageUrl: 'https://opendata.ai/datasets/hud/rents',
      columns: [],
      limitations: [],
      views: [],
    },
  },
  assistantRequest: { text: 'Fix this', checks: ['Contrast'], key: 'request' },
  autosaveArmed: true,
  saveStatus: 'failed',
  conflictRevision: 42,
  storeStopped: true,
  signedOut: true,
  saveFailureKind: 'full',
  unsavedSince: 123,
  access: 'viewer',
  unavailableReason: 'Storage is unavailable.',
  visualizeTab: 'layout',
  routeStep: 'data',
  question: 'change',
  roles: { time: 'year' },
  width: 900,
  zoom: { fit: false, level: 1.5 },
  replay: 3,
  previewYear: '2021',
  selectionResets: 4,
  diagnostics: [diagnostic],
  tableColumn: { field: 'revenue', index: 1 },
  selectedPart: { kind: 'chrome', key: 'title' },
  requestTarget: { kind: 'column', field: 'revenue' },
  markDrafts: new Map([['Amazon', 'Sales rose']]),
  selectedMark: { field: 'company', category: 'Amazon' },
  assistantSetupVisible: true,
  markedChange: { operation: 'chrome.setTitle', key: 'mark', replyId: 'reply', changeIndex: 0 },
  changeReveal: { operation: 'chrome.setTitle', key: 'reveal', tab: 'layout' },
  focusRequest: { key: 'focus', field: 'title' },
  unplaced: ['note'],
  drawnTicks: { y: { first: 0, last: 600, count: 4 } },
  placementTool: { type: 'range', axis: 'x' },
  renderError: 'Could not draw.',
  dataView: 'prepared',
  revealedCell: { row: '3', column: 'revenue' },
  imageOptions: {
    format: 'svg',
    size: { preset: 'chart' },
    scale: 1,
    background: 'transparent',
    chartOnly: true,
  },
  previewWidth: 900,
  exporting: true,
  dialog: 'fix',
  importDraft: 'State,Rent\nIllinois,1200',
  patch,
  cellDraftNotice: { message: 'Unsaved cell', body: 'Review this value.' },
  notice: { tone: 'warning', message: 'A notice.', source: 'command' },
} satisfies EditorState;

const openKeeps = {
  cellDraftNotice: 'Reload keeps text on this chart. A different chart ID mounts a fresh provider.',
  access: 'The chart lock controls access, including the reload before taking ownership.',
  visualizeTab: 'The desk keeps the current inspector tab.',
  routeStep: 'Routing belongs to the desk.',
  question: 'The desk keeps the suggestion question.',
  width: 'The desk keeps the preview width.',
  zoom: 'Zoom belongs to the desk.',
  replay: 'The desk keeps the entrance counter.',
  diagnostics: 'The preview replaces diagnostics after drawing.',
  renderError: 'The preview reports recovery after drawing.',
  dataView: 'The desk keeps the source or prepared view.',
  imageOptions: 'Export settings belong to the session.',
  previewWidth: 'The preview reports its next measurement.',
  exporting: 'An export in progress belongs to the session.',
} satisfies Partial<Record<keyof EditorState, string>>;

const importKeeps = {
  assistantUnreadable: 'The saved conversation is still there and still unread.',
  cellDraftNotice: 'Replacing the table cannot discard the text kept for recovery.',
  history: 'The import operation already recorded the new project and undo step.',
  autosaveArmed: 'The import operation already armed autosave.',
  saveStatus: 'The existing save cycle continues.',
  conflictRevision: 'An import still competes with the same saved revision.',
  storeStopped: 'Importing cannot restart storage.',
  signedOut: 'Importing cannot restore a session.',
  saveFailureKind: 'The existing save failure remains until a save succeeds.',
  unsavedSince: 'The first unsaved edit time remains.',
  access: 'The chart lock still controls this chart.',
  unavailableReason: 'Importing cannot restore storage.',
  notice: 'The in-chart import keeps the current notice.',
  visualizeTab: 'The desk keeps the current inspector tab.',
  routeStep: 'Routing belongs to the desk.',
  question: 'The desk keeps the suggestion question.',
  width: 'The desk keeps the preview width.',
  zoom: 'Zoom belongs to the desk.',
  replay: 'The desk keeps the entrance counter.',
  diagnostics: 'The preview replaces diagnostics after drawing.',
  renderError: 'The preview reports recovery after drawing.',
  dataView: 'The desk keeps the source or prepared view.',
  imageOptions: 'Export settings belong to the session.',
  previewWidth: 'The preview reports its next measurement.',
  exporting: 'An export in progress belongs to the session.',
} satisfies Partial<Record<keyof EditorState, string>>;

const cleared = {
  social: {
    enabled: false,
    activeId: 'builtin:instagram-portrait',
    scope: 'size',
    checkedIds: null,
    proof: false,
  },
  assistant: null,
  findDataRequest: null,
  assistantRequest: null,
  assistantSetupVisible: false,
  roles: {},
  previewYear: null,
  selectionResets: 5,
  tableColumn: null,
  selectedPart: null,
  requestTarget: null,
  selectedMark: null,
  markDrafts: new Map(),
  markedChange: null,
  changeReveal: null,
  focusRequest: null,
  unplaced: [],
  drawnTicks: {},
  placementTool: null,
  revealedCell: null,
  dialog: null,
  importDraft: null,
  patch: null,
} satisfies Partial<EditorState>;

function checkEveryField(
  action: EditorAction,
  keeps: Partial<Record<keyof EditorState, string>>,
  reset: Partial<EditorState>,
) {
  const initial = initialEditorState();
  const start = { ...initial, ...dirty };
  const expected = new Map<string, unknown>(Object.entries(reset));
  for (const [key, value] of Object.entries(start)) if (key in keeps) expected.set(key, value);
  for (const key of Object.keys(start))
    expect(expected.has(key), `${action.type}: ${key} needs a reset or a keep reason`).toBe(true);
  expect(Object.keys(dirty).sort(), 'Every editor key must be dirtied').toEqual(
    Object.keys(start).sort(),
  );
  const defaults = new Map(Object.entries(initial));
  for (const [key, value] of Object.entries(dirty))
    expect(value, `${key} must start dirty`).not.toEqual(defaults.get(key));
  const next = new Map(Object.entries(editorReducer(start, action)));
  expect([...next.keys()].sort()).toEqual(Object.keys(start).sort());
  for (const key of Object.keys(start)) {
    expect(next.get(key), `${action.type}: ${key}`).toEqual(expected.get(key));
  }
}

it('opening a chart resets or deliberately keeps every editor field', () => {
  const project = titled('Opened');
  checkEveryField({ type: 'chartOpened', project, revision: 1 }, openKeeps, {
    ...cleared,
    assistantUnreadable: false,
    history: { past: [], present: project, future: [] },
    autosaveArmed: false,
    storeStopped: false,
    signedOut: false,
    saveStatus: 'saved',
    conflictRevision: null,
    saveFailureKind: null,
    unsavedSince: null,
    unavailableReason: null,
    notice: null,
  });
});

it('importing data resets or deliberately keeps every editor field', () => {
  checkEveryField({ type: 'imported' }, importKeeps, {
    ...cleared,
    assistant: {
      sendRows: false,
      transcript: {
        entries: [
          ...dirty.assistant.transcript.entries,
          {
            role: 'divider',
            id: expect.any(String),
            text: `Data changed: ${before.source.length} rows to ${after.source.length} rows.`,
          },
        ],
      },
    },
  });
});

it('accepting a proposal keeps the member record through the import reset', () => {
  checkEveryField(
    { type: 'proposalAccepted' },
    { ...importKeeps, assistant: 'The transcript stays with the accepted data.' },
    cleared,
  );
});
