import { pendingTableProject } from '@openstudio/core/new-chart';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import type { FindDataRequest } from '../../opendata/request';
import { type EditorAction, type EditorState, editorReducer, initialEditorState } from './state';

const request: FindDataRequest = {
  question: 'Compare rents by state',
  dataset: 'hud/fair-market-rents',
  summary: {
    ref: 'hud/fair-market-rents',
    provider: 'hud',
    slug: 'fair-market-rents',
    name: 'Fair market rents',
    pageUrl: 'https://opendata.ai/datasets/hud/fair-market-rents',
    columns: [],
    limitations: [],
    views: [],
  },
};

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000 });
  onTestFinished(() => {
    vi.useRealTimers();
  });
});

function waitingState(): EditorState {
  const opened = editorReducer(initialEditorState(), {
    type: 'chartOpened',
    project: pendingTableProject(request.summary.name),
    revision: 1,
  });
  return editorReducer(opened, { type: 'findDataRequested', request });
}

it('an operation supplying source columns retires the data request', () => {
  const start = waitingState();
  expect(start.findDataRequest).toEqual(request);
  const project = pastedProject(
    dataTable([
      { State: 'Illinois', Rent: 1200 },
      { State: 'Iowa', Rent: 900 },
    ]),
  );
  expect(
    editorReducer(start, { type: 'operationApplied', project, label: 'Replace data' }),
  ).toEqual({
    ...start,
    history: {
      past: [{ project: start.history.present, label: 'Replace data' }],
      present: project,
      future: [],
    },
    autosaveArmed: true,
    unsavedSince: 1_000,
    findDataRequest: null,
  });
});

it('an operation leaving only identity fields keeps the data request', () => {
  const start = waitingState();
  const project = pendingTableProject('Still waiting');
  expect(
    editorReducer(start, { type: 'operationApplied', project, label: 'Rename chart' }),
  ).toEqual({
    ...start,
    history: {
      past: [{ project: start.history.present, label: 'Rename chart' }],
      present: project,
      future: [],
    },
    autosaveArmed: true,
    unsavedSince: 1_000,
  });
  expect(start.findDataRequest).toEqual(request);
});

it('a data request on an already populated chart is cleared in the same reduction', () => {
  const start = initialEditorState();
  expect(editorReducer(start, { type: 'findDataRequested', request })).toEqual(start);
});

it('undo back to the waiting project never restores the retired data request', () => {
  const start = waitingState();
  const project = pastedProject(
    dataTable([
      { State: 'Illinois', Rent: 1200 },
      { State: 'Iowa', Rent: 900 },
    ]),
  );
  const populated = editorReducer(start, {
    type: 'operationApplied',
    project,
    label: 'Replace data',
  });
  expect(populated.findDataRequest).toBeNull();
  expect(editorReducer(populated, { type: 'undone' })).toEqual({
    ...populated,
    history: {
      past: [],
      present: start.history.present,
      future: [{ project, label: 'Replace data' }],
    },
    findDataRequest: null,
  });
});

it.each(['waiting', 'populated'])(
  'an unchanged consistent %s state keeps its reference',
  (kind) => {
    const start = kind === 'waiting' ? waitingState() : initialEditorState();
    expect(editorReducer(start, { type: 'editGroupClosed' })).toBe(start);
  },
);

it('a viewer reopening a populated chart retires its pending request', () => {
  const start = editorReducer(waitingState(), { type: 'chartLockLost' });
  const project = pastedProject(
    dataTable([
      { State: 'Illinois', Rent: 1200 },
      { State: 'Iowa', Rent: 900 },
    ]),
  );
  const action: EditorAction = { type: 'chartOpened', project, revision: 2 };
  expect(editorReducer(start, action)).toEqual(
    editorReducer({ ...start, findDataRequest: null }, action),
  );
});

it.each<[EditorState['access'], FindDataRequest | null]>([
  ['owner', null],
  ['viewer', request],
])(
  'a chart still waiting for data, reopened as %s, keeps its request only for a viewer',
  (access, kept) => {
    const start = { ...waitingState(), access };
    const project = pendingTableProject(request.summary.name);
    const next = editorReducer(start, { type: 'chartOpened', project, revision: 2 });
    expect(next.history.present).toBe(project);
    expect(next.findDataRequest).toEqual(kept);
  },
);

it.each<EditorState['access']>(['owner', 'viewer'])(
  'an outside chart change supplying columns retires the request for an %s',
  (access) => {
    const start = { ...waitingState(), access };
    const project = pastedProject(
      dataTable([
        { State: 'Illinois', Rent: 1200 },
        { State: 'Iowa', Rent: 900 },
      ]),
    );
    const action: EditorAction = {
      type: 'outsideChartChanged',
      base: start.history.present,
      project,
    };
    expect(editorReducer(start, action)).toEqual(
      editorReducer({ ...start, findDataRequest: null }, action),
    );
  },
);

it('redo supplying columns retires a request made on the empty project', () => {
  const start = waitingState();
  const project = pastedProject(
    dataTable([
      { State: 'Illinois', Rent: 1200 },
      { State: 'Iowa', Rent: 900 },
    ]),
  );
  const withRedo = {
    ...start,
    history: { ...start.history, future: [{ project, label: 'Replace data' }] },
  };
  expect(editorReducer(withRedo, { type: 'redone' })).toEqual({
    ...withRedo,
    history: {
      past: [{ project: start.history.present, label: 'Replace data' }],
      present: project,
      future: [],
    },
    autosaveArmed: true,
    unsavedSince: 1_000,
    findDataRequest: null,
  });
});
