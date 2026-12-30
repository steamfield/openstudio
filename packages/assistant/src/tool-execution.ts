/**
 * Executes one tool call of an assistant reply: chart operations, `compute_rows`, `suggest_text`
 * and `start_candidate` synchronously, find-data host tools and `render_chart` awaited, and
 * settles each outcome into the tool result the model gets back or the ending it causes.
 */

import {
  CANDIDATE_TOOL,
  type CandidateInput,
  parseCandidateInput,
} from '@openstudio/core/assistant/candidate';
import {
  COMPUTE_TOOL,
  type ComputeResult,
  computeRows,
  parseComputeInput,
} from '@openstudio/core/assistant/compute';
import {
  checkDraftingCall,
  checkFigures,
  DRAFTING_OPERATIONS,
  type FigureSource,
} from '@openstudio/core/assistant/figures';
import {
  parseSuggestInput,
  SUGGEST_TOOL,
  type SuggestInput,
} from '@openstudio/core/assistant/suggest';
import { COMPARE_TOOL } from '@openstudio/core/assistant/tool-specs/compare';
import { toolOperation } from '@openstudio/core/assistant/tools';
import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { sequenceRowsRefusal } from '@openstudio/core/assistant/withheld';
import { matchesAcceptedSource } from '@openstudio/core/opendata/accepted-source';
import { applyOperation } from '@openstudio/core/operations/apply';
import {
  type OperationCall,
  OperationInputError,
  RowsWithheldError,
} from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { type ComparedTurn, runComparison, upcomingYears } from './compare-tool';
import type { HostTool, HostToolOutcome, ReplyEnding, ReplyOptions } from './loop';
import type { ToolResult, TurnEvent } from './model-client';
import { checkRenderOutput } from './render-output';

const MAX_CANDIDATES = 3;

/** The model-facing refusal for an operation call before any `start_candidate`; never shown to the author. */
export const CANDIDATE_FIRST_MESSAGE =
  'No candidate is open. Call start_candidate before any chart operation.';
const CANDIDATE_LIMIT_MESSAGE = `This request already has ${MAX_CANDIDATES} candidates, the most it can show. Finish without starting another.`;

/** Any successful tool call resets both limits and all previous refusal messages. */
const MAX_CONSECUTIVE_REFUSALS_PER_TOOL = 6;
const MAX_CONSECUTIVE_REFUSALS_PER_REPLY = 8;
const REFUSAL_WARNING =
  'A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

const REPEATED_CALL_MESSAGE =
  'You already made that exact call in this reply. Make a different change or finish.';

// Find-data reads may retry after transient failures within their own call budget.
const REPEATABLE_READS = new Set(['find_datasets', 'describe_dataset', 'preview_query']);

/** JSON with object keys sorted at every depth; array order remains significant. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key: string, item: unknown) =>
    item !== null && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );
}

function callKey(toolCall: ToolCallEvent, candidate: number | null): string {
  return stableJson([candidate, toolCall.name, toolCall.input]);
}

/** One tool call the model made in a turn. */
export type ToolCallEvent = Extract<TurnEvent, { type: 'toolCall' }>;

type ToolExecution =
  | { ok: true; content: string }
  | { ok: false; message: string }
  | { ok: false; message: string; code: 'rowsWithheld'; correctable: boolean };

type CompletedTool = HostToolOutcome | Extract<ToolExecution, { ok: false }>;

/** What one tool call produced, or that the reply was aborted while a host tool ran. */
type CallOutcome = CompletedTool | { stopped: true };

const STOPPED: CallOutcome = { stopped: true };

const UNKNOWN_TOOL_MESSAGE = 'Unknown tool. Call one of the tools in this request.';

/** What a reply's tool calls have done so far: counts, failures, computed tables and changes. */
export interface LoopState {
  toolCallsExecuted: number;
  /** The model turn whose calls are running, counted from 1. */
  turn: number;
  readonly refusalsByTool: Map<string, { count: number; message: string; turn: number }>;
  readonly successfulCalls: Map<StudioProject | null, Set<string>>;
  consecutiveRefusals: number;
  readonly computed: ComputeResult[];
  compared?: ComparedTurn;
  rowsNeeded?: {
    ending: Extract<ReplyEnding, { kind: 'failed' }>;
    correctable: boolean;
  };
  hiddenText?: boolean;
  readonly comparisonYears: string[];
  readonly changes: ReplyChange[];
  /** Candidates opened so far; always 0 in edit mode. */
  candidates: number;
  /** The model refused image input earlier in this reply, so later PNGs become SVG requests. */
  imagesRefused: boolean;
  /** Candidates mode: the project when the reply started, which candidate figures are checked against. */
  readonly requestProject?: StudioProject;
}

/** Whether `error` is the reply's own abort rather than a failure that came after it. */
export function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (!signal.aborted) return false;
  if (error === signal.reason) return true;
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
  );
}

/** Whether the reply builds chart candidates. */
export function isCandidates(options: Pick<ReplyOptions, 'mode'>): boolean {
  return options.mode === 'candidates' || options.mode === 'quick-candidates';
}

/** Whether the reply finds data with the caller's host tools. */
export function isFindData(options: Pick<ReplyOptions, 'mode'>): boolean {
  return options.mode === 'find-data';
}

/** The caller's render tool when this reply's mode offers it: only edit and opendata-edit do. */
export function offeredRenderTool(
  options: Pick<ReplyOptions, 'mode' | 'renderChart'>,
): HostTool | undefined {
  const mode = options.mode ?? 'edit';
  return mode === 'edit' || mode === 'opendata-edit' ? options.renderChart : undefined;
}

function formatToolError(toolName: string, message: string): string {
  return `${toolName} failed: ${message}`;
}

function invalidJsonFailure(): ToolExecution {
  return {
    ok: false,
    message: "Invalid JSON arguments. Send one JSON object that matches the tool's input schema.",
  };
}

function runComputeTool(
  input: unknown,
  options: ReplyOptions,
  computed: ComputeResult[],
): ToolExecution {
  try {
    const parsed = parseComputeInput(input);
    const table = computeRows(options.project(), parsed, { sendRows: options.sendRows });
    computed.push(table);
    return { ok: true, content: JSON.stringify(table) };
  } catch (error) {
    if (error instanceof RowsWithheldError)
      return {
        ok: false,
        code: 'rowsWithheld',
        message: error.message,
        correctable: error.canRetryWithAggregate,
      };
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
}

/** Replays mapping edits on a disposable copy, up to the next candidate. */
function figureSource(
  project: StudioProject,
  options: ReplyOptions,
  state: LoopState,
  upcoming: readonly ToolCallEvent[],
): FigureSource {
  let proposed = project;
  let id = 0;
  const preview = { newId: () => `preview-${++id}`, now: () => 0 };
  for (const call of upcoming) {
    if (call.name === CANDIDATE_TOOL.name) break;
    const name = toolOperation(call.name, options.tools);
    if (name !== 'columns.set' && name !== 'chartType.choose') continue;
    const edit = applyOperation(proposed, { name, input: call.input }, preview);
    if (edit.ok) proposed = edit.project;
    else if (edit.reason === 'unexpected') throw new Error(edit.message, { cause: edit.cause });
  }
  return {
    project,
    proposed,
    computed: state.computed,
    comparisonYears:
      options.sendRows && !isCandidates(options)
        ? [...state.comparisonYears, ...upcomingYears(proposed, upcoming)]
        : [],
    sourceAccepted: matchesAcceptedSource(proposed, options.acceptedPublicSource),
  };
}

function runSuggestTool(
  input: unknown,
  upcoming: readonly ToolCallEvent[],
  options: ReplyOptions,
  state: LoopState,
): ToolExecution {
  let parsed: SuggestInput;
  try {
    parsed = parseSuggestInput(input);
  } catch (error) {
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
  const source = figureSource(options.project(), options, state, upcoming);
  for (const option of parsed.options) {
    const figureCheck = checkFigures(option, source, {
      operation: SUGGEST_TOOL.name,
      field: parsed.field,
    });
    if (!figureCheck.ok) return { ok: false, message: figureCheck.message };
  }
  options.onEvent({ type: 'suggestions', field: parsed.field, options: parsed.options });
  return { ok: true, content: 'Suggestions shown to the author.' };
}

function runCandidateTool(
  input: unknown,
  options: ReplyOptions,
  state: LoopState,
  upcoming: readonly ToolCallEvent[],
): ToolExecution {
  if (state.candidates >= MAX_CANDIDATES) return { ok: false, message: CANDIDATE_LIMIT_MESSAGE };
  let parsed: CandidateInput;
  try {
    parsed = parseCandidateInput(input);
  } catch (error) {
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
  const source = figureSource(state.requestProject ?? options.project(), options, state, upcoming);
  for (const field of ['title', 'caption'] as const) {
    const figureCheck = checkFigures(parsed[field], source, {
      operation: CANDIDATE_TOOL.name,
      field,
    });
    if (!figureCheck.ok) return { ok: false, message: figureCheck.message };
  }
  state.candidates += 1;
  options.onEvent({ type: 'candidate', title: parsed.title, caption: parsed.caption });
  return {
    ok: true,
    content: `Candidate ${state.candidates} of at most ${MAX_CANDIDATES} started from the chart as it was when the request was sent.`,
  };
}

function operationRefusal(
  project: StudioProject,
  call: OperationCall,
  options: ReplyOptions,
  state: LoopState,
  upcoming: readonly ToolCallEvent[],
): Extract<ToolExecution, { ok: false }> | undefined {
  if (!options.sendRows) {
    const refusal = sequenceRowsRefusal(call, project);
    if (refusal) return { ok: false, ...refusal, correctable: true };
  }
  if (DRAFTING_OPERATIONS.includes(call.name)) {
    const figureCheck = checkDraftingCall(call, figureSource(project, options, state, upcoming));
    if (!figureCheck.ok) return { ok: false, message: figureCheck.message };
  }
}

/** Let an approval show subsequent edits up to the next read, refusal or turn boundary. */
async function runOperationTool(
  call: OperationCall,
  options: ReplyOptions,
  state: LoopState,
  upcoming: readonly ToolCallEvent[],
): Promise<ToolExecution> {
  const refusal = operationRefusal(options.project(), call, options, state, upcoming);
  if (refusal) return refusal;
  const outcome = await options.apply(call, (index, project) => {
    const next = upcoming[index];
    if (!next || typeof next.input === 'string') return;
    const name = toolOperation(next.name, options.tools);
    if (!name) return;
    const edit = { name, input: next.input };
    if (!operationRefusal(project, edit, options, state, upcoming.slice(index + 1))) return edit;
  });
  if (!outcome.ok) return outcome;
  if (outcome.alreadyApplied) return { ok: true, content: outcome.label };
  const change: ReplyChange = {
    operation: call.name,
    label: outcome.label,
    ...(outcome.notice === undefined ? {} : { notice: outcome.notice }),
    ...(outcome.ref === undefined ? {} : { ref: outcome.ref }),
  };
  state.changes.push(change);
  options.onEvent({ type: 'change', change });
  const detail = [outcome.notice, outcome.preview].filter(Boolean).join(' ');
  const content = detail ? `${outcome.label}\n${detail}` : outcome.label;
  return { ok: true, content };
}

function executeChartToolCall(
  toolCall: ToolCallEvent,
  options: ReplyOptions,
  state: LoopState,
  upcoming: readonly ToolCallEvent[],
): ToolExecution | Promise<ToolExecution> {
  const candidates = isCandidates(options);
  if (toolCall.name === COMPUTE_TOOL.name && options.mode !== 'quick-candidates') {
    if (typeof toolCall.input === 'string') return invalidJsonFailure();
    return runComputeTool(toolCall.input, options, state.computed);
  }
  if (!candidates && toolCall.name === COMPARE_TOOL.name) {
    if (typeof toolCall.input === 'string') return invalidJsonFailure();
    return runComparison(toolCall.input, options, state, upcoming);
  }
  if (!candidates && toolCall.name === SUGGEST_TOOL.name) {
    if (typeof toolCall.input === 'string') return invalidJsonFailure();
    return runSuggestTool(toolCall.input, upcoming, options, state);
  }
  if (candidates && toolCall.name === CANDIDATE_TOOL.name) {
    if (typeof toolCall.input === 'string') return invalidJsonFailure();
    return runCandidateTool(toolCall.input, options, state, upcoming);
  }
  if (options.mode === 'opendata-edit' && toolCall.name === 'revise_opendata')
    return {
      ok: false,
      message: 'Call revise_opendata with a non-empty question before making any chart changes.',
    };
  const operation = toolOperation(toolCall.name, options.tools);
  if (operation === undefined) return { ok: false, message: UNKNOWN_TOOL_MESSAGE };
  if (candidates && state.candidates === 0) return { ok: false, message: CANDIDATE_FIRST_MESSAGE };
  // Adapters pass the raw argument string when streamed JSON fails to parse.
  if (typeof toolCall.input === 'string') return invalidJsonFailure();
  return runOperationTool({ name: operation, input: toolCall.input }, options, state, upcoming);
}

/**
 * Awaits a host tool's run. An abort while it ran wins over its outcome, so a late result never
 * reaches the model; any other rejection is unexpected and propagates.
 * @throws {InvalidRenderOutputError} When the outcome carries an unreadable PNG.
 */
async function runHostToolCall(
  tool: HostTool | undefined,
  toolCall: ToolCallEvent,
  options: ReplyOptions,
): Promise<CallOutcome> {
  if (tool === undefined) return { ok: false, message: UNKNOWN_TOOL_MESSAGE };
  if (typeof toolCall.input === 'string') return invalidJsonFailure();
  try {
    const outcome = await tool.run(toolCall.input, options.signal);
    return options.signal.aborted ? STOPPED : checkRenderOutput(toolCall.name, outcome);
  } catch (error) {
    if (isAbortError(error, options.signal)) return STOPPED;
    throw error;
  }
}

function recordSuccess(state: LoopState, project: StudioProject | null, key: string): void {
  const calls = state.successfulCalls.get(project) ?? new Set<string>();
  calls.add(key);
  state.successfulCalls.set(project, calls);
}

/** A drawing left out of a batch can be requested on its own on this same chart. */
export function retryOmittedRender(state: LoopState, project: StudioProject, call: ToolCallEvent) {
  state.successfulCalls.get(project)?.delete(callKey(call, null));
}

function hostToolFor(toolCall: ToolCallEvent, options: ReplyOptions): HostTool | undefined {
  return options.hostTools?.find(({ definition }) => definition.name === toolCall.name);
}

function renderToolFor(toolCall: ToolCallEvent, options: ReplyOptions): HostTool | undefined {
  const tool = offeredRenderTool(options);
  return tool?.definition.name === toolCall.name ? tool : undefined;
}

/**
 * Runs one tool call: a host tool in find-data mode, the render tool where it is offered,
 * otherwise a chart or auxiliary tool.
 * @param upcoming - The rest of this turn's calls, used to preview the proposed mapping.
 * @throws {Error} When a mapping operation fails unexpectedly during preview.
 * @throws Whatever a host tool rejects with other than the reply's abort.
 * @throws {InvalidRenderOutputError} When a host tool's success carries an unreadable PNG.
 */
export async function executeToolCall(
  toolCall: ToolCallEvent,
  options: ReplyOptions,
  state: LoopState,
  upcoming: readonly ToolCallEvent[],
): Promise<CallOutcome> {
  // Raw strings are the adapters' unparsed JSON arguments; preserve their invalid-JSON refusal.
  const candidate =
    isCandidates(options) && toolCall.name !== CANDIDATE_TOOL.name ? state.candidates : null;
  // start_candidate is reply-wide even when the preceding candidate changed its project.
  const project = toolCall.name === CANDIDATE_TOOL.name ? null : options.project();
  const renderTool = renderToolFor(toolCall, options);
  const key =
    typeof toolCall.input === 'string' || REPEATABLE_READS.has(toolCall.name)
      ? undefined
      : callKey(toolCall, candidate);
  if (key !== undefined && state.successfulCalls.get(project)?.has(key)) {
    return { ok: false, message: REPEATED_CALL_MESSAGE };
  }
  const outcome = isFindData(options)
    ? await runHostToolCall(hostToolFor(toolCall, options), toolCall, options)
    : renderTool
      ? await runHostToolCall(renderTool, toolCall, options)
      : await executeChartToolCall(toolCall, options, state, upcoming);
  if (key !== undefined && !('stopped' in outcome) && outcome.ok) {
    recordSuccess(state, project, key);
    // Operations return a new project even when nothing changed, so a call that left the
    // project as it was is also recorded against the result: repeating it again is a loop.
    const after = project === null ? null : options.project();
    if (after !== project && after !== null && stableJson(project) === stableJson(after)) {
      recordSuccess(state, after, key);
    }
  }
  return outcome;
}

/**
 * Turns one call's outcome into the tool result sent back to the model, or the ending it causes:
 * `hostEnded` for a host tool's ending outcome, `failed` when its refusal repeats the previous
 * message, or the per-tool or reply-wide consecutive refusal limit is reached.
 */
export function settleToolCall(
  toolCall: ToolCallEvent,
  outcome: CompletedTool,
  state: LoopState,
  options: Pick<ReplyOptions, 'mode'>,
): ToolResult | ReplyEnding {
  const { id, name } = toolCall;
  if (outcome.ok) {
    if (
      state.rowsNeeded?.correctable &&
      (name === COMPARE_TOOL.name || state.rowsNeeded.ending.operation === name)
    )
      state.rowsNeeded = undefined;
    state.refusalsByTool.clear();
    state.consecutiveRefusals = 0;
    const png = outcome.pngBase64 === undefined ? {} : { pngBase64: outcome.pngBase64 };
    return { id, name, content: outcome.content, isError: false, ...png };
  }
  if ('end' in outcome) {
    return { kind: 'hostEnded', tool: name, message: outcome.message, cause: outcome.cause };
  }
  if (
    'code' in outcome &&
    outcome.code === 'rowsWithheld' &&
    state.rowsNeeded?.correctable !== false &&
    !isCandidates(options) &&
    !isFindData(options)
  ) {
    state.rowsNeeded = {
      ending: { kind: 'failed', operation: name, message: outcome.message, code: outcome.code },
      correctable: outcome.correctable,
    };
  }
  state.consecutiveRefusals += 1;
  const previous = state.refusalsByTool.get(name);
  const count = (previous?.count ?? 0) + 1;
  state.refusalsByTool.set(name, { count, message: outcome.message, turn: state.turn });
  // A response that forgets start_candidate repeats the mistake in every call before it can hear of it.
  const unseen = outcome.message === CANDIDATE_FIRST_MESSAGE && previous?.turn === state.turn;
  if (
    (previous?.message === outcome.message && !unseen) ||
    count >= MAX_CONSECUTIVE_REFUSALS_PER_TOOL ||
    state.consecutiveRefusals >= MAX_CONSECUTIVE_REFUSALS_PER_REPLY
  ) {
    if (state.rowsNeeded?.correctable === false) return state.rowsNeeded.ending;
    return {
      kind: 'failed',
      operation: name,
      message: outcome.message,
      ...('code' in outcome && { code: outcome.code }),
    };
  }
  return {
    id,
    name,
    content: `${formatToolError(name, outcome.message)} ${REFUSAL_WARNING}`,
    isError: true,
  };
}

/** A fresh state for one reply; candidates mode also keeps the project as the request saw it. */
export function createLoopState(options: ReplyOptions, changes: ReplyChange[]): LoopState {
  return {
    toolCallsExecuted: 0,
    turn: 0,
    refusalsByTool: new Map(),
    successfulCalls: new Map(),
    consecutiveRefusals: 0,
    computed: [],
    comparisonYears: [],
    changes,
    candidates: 0,
    imagesRefused: false,
    ...(isCandidates(options) ? { requestProject: options.project() } : {}),
  };
}
