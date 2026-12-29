/** Routes a comparison to a host answer or to shared evidence for a chart edit. */
import {
  type Comparison,
  compareValues,
  displayedPercent,
} from '@openstudio/core/assistant/compare';
import { COMPUTE_LIMITS, type ComputeResult } from '@openstudio/core/assistant/compute';
import { COMPARE_TOOL, parseComparison } from '@openstudio/core/assistant/tool-specs/compare';
import { OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { ReplyEnding, ReplyOptions, ReplyResult } from './loop';
import type { NativeMessage } from './model-client';
import type { LoopState, ToolCallEvent } from './tool-execution';

/** A mixed request can continue only with permission to send comparison evidence. */
export interface ComparedTurn {
  comparison: Comparison;
  forEdit: boolean;
}

function calculate(project: StudioProject, input: unknown) {
  try {
    const { fields, forEdit } = parseComparison(input);
    const outcome = compareValues(project, fields);
    return outcome.ok ? { ...outcome, forEdit } : outcome;
  } catch (error) {
    if (error instanceof OperationInputError) return { ok: false as const, message: error.message };
    throw error;
  }
}

/** Preview a later comparison for period claims without allowing a refused input to count. */
export function upcomingYears(project: StudioProject, calls: readonly ToolCallEvent[]) {
  const call = calls.find((call) => call.name === COMPARE_TOOL.name);
  if (!call) return [];
  const outcome = calculate(project, call.input);
  if (!outcome.ok) return [];
  const { start, end } = outcome.comparison.input;
  return [start, end];
}

function sharedConclusion({ leaders, conclusion }: Comparison) {
  return leaders.length > COMPUTE_LIMITS.rows
    ? `${leaders.length} groups tied for the lead.`
    : conclusion;
}

function evidence(comparison: Comparison) {
  const totalRows = comparison.rows.length;
  const limit = COMPUTE_LIMITS.rows;
  const truncated = totalRows > limit;
  const leaders = comparison.leaders.slice(0, limit);
  const selected = new Set(leaders);
  const visible = truncated
    ? [
        ...comparison.rows.filter((row) => selected.has(row.label)),
        ...comparison.rows.filter((row) => !selected.has(row.label)),
      ].slice(0, limit)
    : comparison.rows;
  return {
    ...comparison,
    conclusion: sharedConclusion(comparison),
    leaders,
    rows: visible,
    totalRows,
    truncated,
  };
}

function serialize(comparison: ReturnType<typeof evidence>) {
  const rows = comparison.rows.map(({ label, start, end, absolute, percent, percentText }) => ({
    label,
    start,
    end,
    absolute,
    percent,
    ...(percent === null && { reason: percentText }),
  }));
  return JSON.stringify({ ...comparison, rows });
}

function figures({ rows, totalRows, truncated }: ReturnType<typeof evidence>): ComputeResult {
  return {
    columns: ['absolute', 'percent', 'displayPercent'],
    rows: rows.map(({ absolute, percent }) => ({
      absolute,
      percent,
      displayPercent: percent === null ? null : displayedPercent(percent),
    })),
    totalRows,
    truncated,
  };
}

/** Records only permitted numbers for drafting. A local success terminates before another turn. */
export function runComparison(
  input: unknown,
  options: ReplyOptions,
  state: LoopState,
  upcoming: readonly ToolCallEvent[],
) {
  const outcome = calculate(options.project(), input);
  if (!outcome.ok) return outcome;
  const { comparison } = outcome;
  const forEdit =
    outcome.forEdit ||
    state.changes.length > 0 ||
    upcoming.some((call) => options.tools.some((tool) => tool.name === call.name));
  state.compared = { comparison, forEdit };
  if (!options.sendRows || !forEdit) return { ok: true as const, content: '' };
  const shared = evidence(comparison);
  state.computed.push(figures(shared));
  state.comparisonYears.push(comparison.input.start, comparison.input.end);
  return { ok: true as const, content: serialize(shared) };
}

/**
 * Replaces speculative text and ends the reply unless a permitted edit needs the evidence.
 * @throws When the caller's event handler throws.
 */
export function deliverComparison(
  { comparison, forEdit }: ComparedTurn,
  options: ReplyOptions,
): ReplyEnding | undefined {
  options.onEvent({ type: 'comparison', comparison, local: !options.sendRows });
  if (options.signal.aborted) return { kind: 'stopped' };
  if (!forEdit) return { kind: 'done' };
  if (!options.sendRows)
    return {
      kind: 'failed',
      operation: COMPARE_TOOL.name,
      code: 'rowsWithheld',
      message: 'Share rows to use the comparison in an edit.',
    };
}

/** Keeps a receipt in place of the model's speculative messages and any tool evidence. */
export function comparisonReply(
  options: ReplyOptions,
  request: NativeMessage,
  comparison: Comparison,
  changes: ReplyResult['changes'],
): ReplyResult {
  const answer = options.sendRows ? comparisonAnswer(comparison) : 'Calculated locally.';
  const summary = [answer, ...changes.map((change) => change.label)].join('\n');
  return {
    ending: { kind: 'done' },
    messages: [...options.messages, request, options.client.assistantMessage(summary)],
    changes,
  };
}

/** Names the fields used, including the value column for a long table. */
export function comparisonHeading({ input, rows }: Comparison) {
  const group =
    input.shape === 'wide'
      ? input.label
      : input.label === undefined
        ? `${rows[0].label} (${input.time})`
        : `${input.value} by ${input.label} (${input.time})`;
  return `${group} from ${input.start} to ${input.end}.`;
}

/** Keeps shared conclusions in message history without copying the underlying evidence table. */
export function comparisonAnswer(comparison: Comparison) {
  return `${comparisonHeading(comparison)} ${sharedConclusion(comparison)}`;
}

/** Describes omissions consistently in the live log and a restored shared reply. */
export function omittedLabels(count: number) {
  return `${count} ${count === 1 ? 'row was' : 'rows were'} omitted because the label was missing.`;
}

function literal(text: string) {
  return text.replace(/[\r\n]+/g, ' ').replace(/([\\|`*_<>[\]&])/g, '\\$1');
}

/** Saves the shared table as ordinary reply markdown, separate from provider history. */
export function comparisonTranscript(comparison: Comparison) {
  const { input, rows, omitted } = comparison;
  const lines = [
    literal(`${comparisonHeading(comparison)} ${comparison.conclusion}`),
    '',
    `| ${literal(input.label ?? 'Measure')} | Absolute | Percentage |`,
    '| --- | ---: | ---: |',
    ...rows.map(
      (row) =>
        `| ${literal(row.label)} | ${literal(row.absoluteText)} | ${literal(row.percentText)} |`,
    ),
  ];
  if (omitted) lines.push('', omittedLabels(omitted));
  return lines.join('\n');
}
