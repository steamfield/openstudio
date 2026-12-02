/**
 * Executes one tool call of an assistant reply: chart operations, `compute_rows`, `suggest_text`
 * and `start_candidate` synchronously, find-data host tools awaited, and settles each outcome into
 * the tool result the model gets back or the ending it causes.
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
  type FigureSource,
} from '@openstudio/core/assistant/figures';
import {
  parseSuggestInput,
  SUGGEST_TOOL,
  type SuggestInput,
} from '@openstudio/core/assistant/suggest';
import { toolOperation } from '@openstudio/core/assistant/tools';
import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { type OperationCall, OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { HostToolOutcome, ReplyEnding, ReplyOptions } from './loop';
import type { ToolResult, TurnEvent } from './model-client';

const MAX_CANDIDATES = 3;

/** The model-facing refusal for an operation call before any `start_candidate`; never shown to the author. */
export const CANDIDATE_FIRST_MESSAGE =
  'No candidate is open. Call start_candidate before any chart operation.';
const CANDIDATE_LIMIT_MESSAGE = `This request already has ${MAX_CANDIDATES} candidates, the most it can show. Finish without starting another.`;

/** Failed calls a tool may have in a row before the reply ends; a success starts the count again. */
const MAX_FAILURES_PER_TOOL = 2;

/** One tool call the model made in a turn. */
export type ToolCallEvent = Extract<TurnEvent, { type: 'toolCall' }>;

type ToolExecution = { ok: true; content: string } | { ok: false; message: string };

/** What one tool call produced, or that the reply was aborted while a host tool ran. */
type CallOutcome = HostToolOutcome | { stopped: true };

const STOPPED: CallOutcome = { stopped: true };

const UNKNOWN_TOOL_MESSAGE = 'Unknown tool. Call one of the tools in this request.';

/** What a reply's tool calls have done so far: counts, failures, computed tables and changes. */
export interface LoopState {
  toolCallsExecuted: number;
  readonly failuresByTool: Map<string, number>;
  readonly computed: ComputeResult[];
  readonly changes: ReplyChange[];
  /** Candidates opened so far; always 0 in edit mode. */
  candidates: number;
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
  return options.mode === 'candidates';
}

/** Whether the reply finds data with the caller's host tools. */
export function isFindData(options: Pick<ReplyOptions, 'mode'>): boolean {
  return options.mode === 'find-data';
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
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
}

function runSuggestTool(
  input: unknown,
  options: ReplyOptions,
  computed: readonly ComputeResult[],
): ToolExecution {
  let parsed: SuggestInput;
  try {
    parsed = parseSuggestInput(input);
  } catch (error) {
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
  const source: FigureSource = { project: options.project(), computed };
  for (const option of parsed.options) {
    const figureCheck = checkFigures(option, source);
    if (!figureCheck.ok) return { ok: false, message: figureCheck.message };
  }
  options.onEvent({ type: 'suggestions', field: parsed.field, options: parsed.options });
  return { ok: true, content: 'Suggestions shown to the author.' };
}

function runCandidateTool(input: unknown, options: ReplyOptions, state: LoopState): ToolExecution {
  if (state.candidates >= MAX_CANDIDATES) return { ok: false, message: CANDIDATE_LIMIT_MESSAGE };
  let parsed: CandidateInput;
  try {
    parsed = parseCandidateInput(input);
  } catch (error) {
    if (error instanceof OperationInputError) return { ok: false, message: error.message };
    throw error;
  }
  const source: FigureSource = {
    project: state.requestProject ?? options.project(),
    computed: state.computed,
  };
  for (const text of [parsed.title, parsed.caption]) {
    const figureCheck = checkFigures(text, source);
    if (!figureCheck.ok) return { ok: false, message: figureCheck.message };
  }
  state.candidates += 1;
  // Each candidate gets its own failure budget, so one refusal per candidate never ends the run.
  state.failuresByTool.clear();
  options.onEvent({ type: 'candidate', title: parsed.title, caption: parsed.caption });
  return {
    ok: true,
    content: `Candidate ${state.candidates} of at most ${MAX_CANDIDATES} started from the chart as it was when the request was sent.`,
  };
}

function runOperationTool(
  call: OperationCall,
  options: ReplyOptions,
  computed: readonly ComputeResult[],
  changes: ReplyChange[],
): ToolExecution {
  const figureCheck = checkDraftingCall(call, { project: options.project(), computed });
  if (!figureCheck.ok) return { ok: false, message: figureCheck.message };
  const outcome = options.apply(call);
  if (!outcome.ok) return { ok: false, message: outcome.message };
  const change: ReplyChange = {
    operation: call.name,
    label: outcome.label,
    ...(outcome.ref === undefined ? {} : { ref: outcome.ref }),
  };
  changes.push(change);
  options.onEvent({ type: 'change', change });
  const content =
    outcome.notice === undefined ? outcome.label : `${outcome.label}\n${outcome.notice}`;
  return { ok: true, content };
}

function executeChartToolCall(
  toolCall: ToolCallEvent,
  options: ReplyOptions,
  state: LoopState,
): ToolExecution {
  const candidates = isCandidates(options);
  if (toolCall.name === COMPUTE_TOOL.name) {
    if (typeof toolCall.input === 'string') return invalidJsonFailure();
    return runComputeTool(toolCall.input, options, state.computed);
  }
  if (!candidates && toolCall.name === SUGGEST_TOOL.name) {
    if (typeof toolCall.input === 'string') return invalidJsonFailure();
    return runSuggestTool(toolCall.input, options, state.computed);
  }
  if (candidates && toolCall.name === CANDIDATE_TOOL.name) {
    if (typeof toolCall.input === 'string') return invalidJsonFailure();
    return runCandidateTool(toolCall.input, options, state);
  }
  const operation = toolOperation(toolCall.name, options.tools);
  if (operation === undefined) return { ok: false, message: UNKNOWN_TOOL_MESSAGE };
  if (candidates && state.candidates === 0) return { ok: false, message: CANDIDATE_FIRST_MESSAGE };
  // Adapters pass the raw argument string when streamed JSON fails to parse.
  if (typeof toolCall.input === 'string') return invalidJsonFailure();
  return runOperationTool(
    { name: operation, input: toolCall.input },
    options,
    state.computed,
    state.changes,
  );
}

/**
 * Awaits the named host tool's run. An abort while it ran wins over its outcome, so a late
 * result never reaches the model; any other rejection is unexpected and propagates.
 */
async function runHostToolCall(
  toolCall: ToolCallEvent,
  options: ReplyOptions,
): Promise<CallOutcome> {
  const tool = options.hostTools?.find(({ definition }) => definition.name === toolCall.name);
  if (tool === undefined) return { ok: false, message: UNKNOWN_TOOL_MESSAGE };
  if (typeof toolCall.input === 'string') return invalidJsonFailure();
  try {
    const outcome = await tool.run(toolCall.input, options.signal);
    return options.signal.aborted ? STOPPED : outcome;
  } catch (error) {
    if (isAbortError(error, options.signal)) return STOPPED;
    throw error;
  }
}

/**
 * Runs one tool call: a host tool in find-data mode, otherwise a chart or auxiliary tool.
 * @throws Whatever a host tool rejects with other than the reply's abort.
 */
export function executeToolCall(
  toolCall: ToolCallEvent,
  options: ReplyOptions,
  state: LoopState,
): Promise<CallOutcome> {
  if (isFindData(options)) return runHostToolCall(toolCall, options);
  return Promise.resolve(executeChartToolCall(toolCall, options, state));
}

/**
 * Turns one call's outcome into the tool result sent back to the model, or the ending it causes:
 * `hostEnded` for a host tool's ending outcome, `failed` once a tool's refusals in a row pass
 * `MAX_FAILURES_PER_TOOL`.
 */
export function settleToolCall(
  toolCall: ToolCallEvent,
  outcome: HostToolOutcome,
  state: LoopState,
): ToolResult | ReplyEnding {
  const { id, name } = toolCall;
  if (outcome.ok) {
    state.failuresByTool.delete(name);
    return { id, name, content: outcome.content, isError: false };
  }
  if ('end' in outcome) {
    return { kind: 'hostEnded', tool: name, message: outcome.message, cause: outcome.cause };
  }
  const failures = (state.failuresByTool.get(name) ?? 0) + 1;
  state.failuresByTool.set(name, failures);
  if (failures > MAX_FAILURES_PER_TOOL) {
    return { kind: 'failed', operation: name, message: outcome.message };
  }
  return { id, name, content: formatToolError(name, outcome.message), isError: true };
}

/** A fresh state for one reply; candidates mode also keeps the project as the request saw it. */
export function createLoopState(options: ReplyOptions, changes: ReplyChange[]): LoopState {
  return {
    toolCallsExecuted: 0,
    failuresByTool: new Map(),
    computed: [],
    changes,
    candidates: 0,
    ...(isCandidates(options) ? { requestProject: options.project() } : {}),
  };
}
