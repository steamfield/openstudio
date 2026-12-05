/**
 * The hero desk's state apart from React: the demo history (the project and
 * the steps Undo walks back through), the inspector's tab, the Title field's
 * draft and the last refusal. Every change to the project is recorded through
 * the shared demo history, so each step carries the label the editor's Undo
 * button would name.
 */
import { DESK_SAMPLE, DESK_SCRIPT_CALLS, type DeskTabId } from '../../../landing/desk';
import { titleOf } from '../../../lib/studio-data';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
  sampleProject,
} from '../../../lib/studio-demo';
import {
  type DemoHistory,
  undoLabel as lastStepLabel,
  type OperationContext,
  playCalls,
  record,
  startHistory,
  undo,
} from '../../shared/demo-history';

// The desk island reads the title through this module, beside the rules that use it.
export { titleOf };

/** The demo history, with its project at the top level, and what only the desk shows. */
export type DeskState = DemoHistory & {
  tab: DeskTabId;
  /** What the Title field and live preview hold; only a commit records history. */
  draft: string;
  /** True while the script shows the Title field's text as selected, before it types over it. */
  selecting: boolean;
  /** The last refusal's own message, until the next change. */
  refusal: string | null;
  /** Ids and time for the operations; a fresh one per run, so every run makes the same ids. */
  context: OperationContext;
};

/** `state` moved to `history`, with the Title field back on that chart's title and no refusal. */
function moveTo(state: DeskState, history: DemoHistory): DeskState {
  return {
    ...state,
    ...history,
    draft: titleOf(history.project),
    selecting: false,
    refusal: null,
  };
}

/** The desk as the script starts it: the sample line chart, nothing to undo, the Chart type tab. */
export function startDesk(): DeskState {
  const history = startHistory(sampleProject(DESK_SAMPLE));
  return {
    ...history,
    tab: 'chart-type',
    draft: titleOf(history.project),
    selecting: false,
    refusal: null,
    context: demoContext('desk'),
  };
}

/** Whether the authored chart matches the start state, regardless of project metadata or identity. */
export function isStartDesk(project: StudioProject): boolean {
  return JSON.stringify(project.spec) === JSON.stringify(startDesk().project.spec);
}

/**
 * `state` after `call`: the next project and a new Undo step, or the same
 * project with the operation's refusal message. A call that changes nothing
 * (choosing the type already shown) adds no step.
 */
export function applyCall(state: DeskState, call: OperationCall): DeskState {
  const result = record(state, call, state.context);
  if (!result.ok) return { ...state, refusal: result.message };
  if (result.history.project === state.project) return { ...state, refusal: null };
  return moveTo(state, result.history);
}

/** The operation that commits `text` as the chart's title. */
export function titleCall(text: string): OperationCall {
  return { name: 'text.set', input: { key: 'title', text } };
}

/** Whether Undo has anything to take back: a title being typed or a change. */
export function canUndo(state: DeskState): boolean {
  return hasTitleDraft(state) || state.past.length > 0;
}

/** True when the Title field holds text that is not yet the chart's title. */
export function hasTitleDraft(state: DeskState): boolean {
  return state.draft !== titleOf(state.project);
}

/**
 * What Undo does: with an uncommitted title it drops that text, as the editor's
 * Undo takes back a title still being typed as one step; otherwise it undoes
 * the last change, and with none it leaves the desk as it is.
 */
export function undoPress(state: DeskState): DeskState {
  if (hasTitleDraft(state)) return { ...state, draft: titleOf(state.project), selecting: false };
  if (state.past.length === 0) return state;
  return moveTo(state, undo(state));
}

/**
 * The step the Undo button names: the title being typed, as the editor
 * labels it, or the last change, or null when there is none yet.
 */
export function undoLabel(state: DeskState): string | null {
  if (hasTitleDraft(state)) {
    const typing = runOperation(state.project, titleCall(state.draft), state.context);
    if (typing.ok) return typing.label;
  }
  return lastStepLabel(state);
}

let end: DeskState | null = null;

/**
 * The desk as the script leaves it, which is also what the server renders:
 * the script's operations run in order on the sample, on the Refine tab. The
 * project is built once, so a desk can tell the end state by identity.
 * @throws {DemoScriptError} When an operation refuses, which means the script no longer fits core.
 */
export function endDesk(): DeskState {
  if (!end) {
    const start = startDesk();
    const history = playCalls(start.project, DESK_SCRIPT_CALLS, start.context);
    end = { ...moveTo(start, history), tab: 'refine' };
  }
  return { ...end, context: demoContext('desk') };
}
