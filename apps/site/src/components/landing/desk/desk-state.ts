/**
 * The hero desk's state apart from React: the project, the steps Undo walks
 * back through, the inspector's tab, the Title field's draft and the last
 * refusal. Every change to the project is an operation run through
 * studio-demo's `runOperation`, so each step carries the label the editor's
 * Undo button would name.
 */
import {
  DESK_SAMPLE,
  DESK_SCRIPT_CALLS,
  type DeskTabId,
  NOTHING_TO_UNDO,
  undoText,
} from '../../../landing/desk';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
  sampleProject,
} from '../../../lib/studio-demo';

/** One change Undo can step back over: the project before it and the change's label. */
export type DeskStep = { before: StudioProject; label: string };

export type DeskState = {
  project: StudioProject;
  /** Earlier steps first; Undo takes the last. */
  history: readonly DeskStep[];
  tab: DeskTabId;
  /** What the Title field holds; the chart's title changes only when it is committed. */
  draft: string;
  /** True while the script shows the Title field's text as selected, before it types over it. */
  selecting: boolean;
  /** The last refusal's own message, until the next change. */
  refusal: string | null;
};

/** Every desk on the page shares one context, so a replay gets the same ids. */
const context = demoContext('desk');

/** The chart's title, or an empty string. */
export function titleOf(project: StudioProject): string {
  const title = project.spec.chrome?.title;
  return typeof title === 'string' ? title : (title?.text ?? '');
}

/** The desk as the script starts it: the sample line chart, nothing to undo, the Chart type tab. */
export function startDesk(): DeskState {
  const project = sampleProject(DESK_SAMPLE);
  return {
    project,
    history: [],
    tab: 'chart-type',
    draft: titleOf(project),
    selecting: false,
    refusal: null,
  };
}

/**
 * `state` after `call`: the next project and a new Undo step, or the same
 * project with the operation's refusal message. A call that changes nothing
 * (choosing the type already shown) adds no step.
 */
export function applyCall(state: DeskState, call: OperationCall): DeskState {
  const result = runOperation(state.project, call, context);
  if (!result.ok) return { ...state, refusal: result.message };
  if (result.project === state.project) return { ...state, refusal: null };
  return {
    ...state,
    project: result.project,
    history: [...state.history, { before: state.project, label: result.label }],
    draft: titleOf(result.project),
    selecting: false,
    refusal: null,
  };
}

/** `state` with its last step undone; unchanged when there is nothing to undo. */
export function undo(state: DeskState): DeskState {
  const last = state.history.at(-1);
  if (!last) return state;
  return {
    ...state,
    project: last.before,
    history: state.history.slice(0, -1),
    draft: titleOf(last.before),
    selecting: false,
    refusal: null,
  };
}

/** The Undo button's words: the last step's label, or that there is none yet. */
export function undoButtonText(state: DeskState): string {
  const last = state.history.at(-1);
  return last ? undoText(last.label) : NOTHING_TO_UNDO;
}

let end: DeskState | null = null;

/**
 * The desk as the script leaves it, which is also what the server renders:
 * the script's operations run in order on the sample, on the Refine tab.
 * @throws {Error} When an operation refuses, which means the script no longer fits core.
 */
export function endDesk(): DeskState {
  if (end) return end;
  let state = startDesk();
  for (const call of DESK_SCRIPT_CALLS) {
    state = applyCall(state, call);
    if (state.refusal) throw new Error(`The hero desk's script was refused: ${state.refusal}`);
  }
  end = { ...state, tab: 'refine' };
  return end;
}
