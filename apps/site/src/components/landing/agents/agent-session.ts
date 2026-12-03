/**
 * Builds the agents demo's five-turn session from the script copy in
 * src/landing/agents.ts: the transcript the AgentDemo plays, and the project and
 * Undo label each change leaves. Every project comes from running core's real
 * operations through the site's seam on the stored OpenData rows, so nothing the
 * chart shows is written by hand. Pure and deterministic: Agents.astro runs it at
 * build time for the server render, the island runs it again in the browser,
 * and the tests run it in Node.
 */
import type { DemoScript, Line, Step } from '@steamfield/ui/script';
import {
  agentsResult,
  findDataTurn,
  highlightTurn,
  rangeTurn,
  suggestTurn,
  titleTurn,
} from '../../../landing/agents';
import {
  assistantReplyLabel,
  assistantToolName,
  importedResult,
  openDataImportCall,
  pendingChart,
  pickedCandidateLabel,
} from '../../../lib/studio-agents';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
} from '../../../lib/studio-demo';

/** The custom body of a tool call: the data plan, or the editor's list of what changed. */
export type SessionBody =
  | { kind: 'plan'; title: string; description: string; rows: number; columns: number }
  | { kind: 'changes'; changes: readonly string[] };

/** The chart and Undo line once a change step has finished. */
export interface ChangeState {
  project: StudioProject;
  /** The label the editor's Undo button shows, such as "Assistant: Highlight Renewables". */
  undo: string;
}

/** One turn: who made its changes, the calls it ran, and where it left the chart. */
export interface SessionTurn {
  /** "reader" when the reader's own press makes the change (the import, a picked suggestion), "assistant" for tool calls. */
  by: 'reader' | 'assistant';
  calls: readonly OperationCall[];
  /** The project and Undo label after the turn's last change. */
  end: ChangeState;
}

/** The demo's script, the state each change step leaves, and the turns in order. */
export interface AgentSession {
  script: DemoScript<SessionBody>;
  /** By script step index: the chart and Undo label once that tool call is done. */
  changes: ReadonlyMap<number, ChangeState>;
  turns: readonly SessionTurn[];
}

/** Thrown at build time when the script asks for a change core refuses. */
export class AgentSessionError extends Error {
  override name = 'AgentSessionError';
}

/** The tool call the reader's "Use this data" press shows as, in the transcript. */
export const USE_DATA_TOOL = 'use_data';

/** The tool call the reader's press on a suggested chart shows as, in the transcript. */
export const PICK_CHART_TOOL = 'pick_chart';

/** Rows of the query preview shown before "… +N lines". */
const PREVIEW_ROWS = 3;

/**
 * Collects steps and change states while the turns run, so each change step's
 * index in the script is the one its state is stored under.
 */
class SessionWriter {
  readonly steps: Step<SessionBody>[] = [];
  readonly changes = new Map<number, ChangeState>();
  readonly turns: SessionTurn[] = [];
  private readonly context = demoContext('agents', () => Date.parse(findDataTurn.retrievedAt));

  constructor(public project: StudioProject) {}

  add(step: Step<SessionBody>): void {
    this.steps.push(step);
  }

  /**
   * Runs `call` on the current project and adds the tool call that shows it,
   * with the operation's own label in its change list and any `args` on its card.
   * @throws {AgentSessionError} When the operation refuses the call.
   */
  change(
    call: OperationCall,
    toolName: string,
    undo: (label: string) => string,
    args?: string,
  ): void {
    const result = runOperation(this.project, call, this.context);
    if (!result.ok) {
      throw new AgentSessionError(
        `The agents demo asks for ${call.name}, which refused: ${result.message}`,
      );
    }
    this.project = result.project;
    this.changes.set(this.steps.length, { project: result.project, undo: undo(result.label) });
    this.add({
      kind: 'tool-call',
      name: toolName,
      ...(args !== undefined && { args }),
      body: { kind: 'custom', data: { kind: 'changes', changes: [result.label] } },
    });
  }

  /** Records a finished turn from its calls and the last change state. */
  endTurn(by: SessionTurn['by'], calls: readonly OperationCall[]): void {
    const end = [...this.changes.values()].at(-1);
    if (!end) throw new AgentSessionError('A turn of the agents demo ended without a change.');
    this.turns.push({ by, calls, end });
  }
}

/** One preview row as the query preview prints it. */
function previewLine(row: readonly (string | number)[]): Line {
  return { text: row.join('  '), tone: 'muted' };
}

/**
 * Turn 1: the question, the search, the query preview and the data plan, then
 * the reader's own "Use this data" press, which imports the rows.
 */
function findData(writer: SessionWriter): void {
  const { proposal } = findDataTurn;
  const { columns, rows } = agentsResult;
  writer.add({ kind: 'user', text: findDataTurn.question });
  writer.add({
    kind: 'tool-call',
    name: 'find_datasets',
    args: findDataTurn.search,
    output: [findDataTurn.searchResult],
  });
  writer.add({
    kind: 'tool-call',
    name: 'preview_query',
    args: findDataTurn.preview,
    meta: `${rows.length} rows`,
    body: { kind: 'code', lang: 'sql', code: proposal.sql, collapsed: true },
    output: rows.slice(0, PREVIEW_ROWS).map(previewLine),
    more: rows.length - PREVIEW_ROWS,
  });
  writer.add({
    kind: 'tool-call',
    name: 'propose_data',
    args: proposal.dataset,
    body: {
      kind: 'custom',
      data: {
        kind: 'plan',
        title: proposal.title,
        description: proposal.description,
        rows: rows.length,
        columns: columns.length,
      },
    },
  });
  writer.add({ kind: 'agent-text', text: findDataTurn.reply });
  const imported = openDataImportCall(
    { proposal, imported: importedResult(agentsResult) },
    { pageUrl: findDataTurn.pageUrl, retrievedAt: findDataTurn.retrievedAt },
  );
  writer.change(imported, USE_DATA_TOOL, (label) => label);
  writer.endTurn('reader', [imported]);
}

/**
 * Checks that every suggested chart builds on the imported rows, so the
 * transcript never offers one the editor would refuse.
 * @throws {AgentSessionError} Naming the suggestion that does not build.
 */
function checkSuggestions(project: StudioProject): void {
  const context = demoContext('agents-suggestions');
  for (const { title, type, assignment } of suggestTurn.suggestions) {
    const call = { name: 'chartType.choose', input: { type, assignment } } as const;
    const result = runOperation(project, call, context);
    if (!result.ok)
      throw new AgentSessionError(`The suggestion "${title}" does not build: ${result.message}`);
  }
}

/**
 * Turn 2: the reader asks for suggestions, the assistant starts one candidate
 * per suggestion, and the reader presses the first, which builds it as one
 * Undo step named for its title.
 */
function suggestCharts(writer: SessionWriter): void {
  writer.add({ kind: 'user', text: suggestTurn.request });
  for (const { title, caption } of suggestTurn.suggestions) {
    writer.add({ kind: 'tool-call', name: 'start_candidate', args: title, output: [caption] });
  }
  writer.add({ kind: 'agent-text', text: suggestTurn.reply });
  const [picked] = suggestTurn.suggestions;
  const choose: OperationCall = {
    name: 'chartType.choose',
    input: { type: picked.type, assignment: picked.assignment },
  };
  writer.change(choose, PICK_CHART_TOOL, () => pickedCandidateLabel(picked.title), picked.title);
  writer.endTurn('reader', [choose]);
}

/**
 * An assistant turn: the reader's request, the tool calls, then the assistant's
 * reply. The editor records a reply's calls as one Undo step, named for its first change.
 */
function assistantTurn(
  writer: SessionWriter,
  turn: { request: string; reply: string },
  calls: readonly OperationCall[],
): void {
  writer.add({ kind: 'user', text: turn.request });
  let replyLabel: string | undefined;
  for (const call of calls) {
    writer.change(call, assistantToolName(call.name), (label) => {
      replyLabel ??= assistantReplyLabel(label);
      return replyLabel;
    });
  }
  writer.add({ kind: 'agent-text', text: turn.reply });
  writer.endTurn('assistant', calls);
}

/**
 * The whole session: turn 1's import, turn 2's picked suggestion, then the three assistant turns.
 * @throws {AgentSessionError} When an operation refuses a call or a suggestion does not build.
 */
export function buildAgentSession(): AgentSession {
  const writer = new SessionWriter(pendingChart(findDataTurn.proposal.title));
  findData(writer);
  checkSuggestions(writer.project);
  suggestCharts(writer);
  const { range } = rangeTurn;
  assistantTurn(writer, rangeTurn, [
    {
      name: 'annotation.add',
      input: { draft: { kind: 'range', axis: 'x', x: '', y: '', ...range } },
    },
  ]);
  assistantTurn(writer, highlightTurn, [
    { name: 'colors.setHighlight', input: { values: [highlightTurn.series] } },
  ]);
  assistantTurn(writer, titleTurn, [
    { name: 'text.set', input: { key: 'title', text: titleTurn.title } },
    { name: 'text.set', input: { key: 'source', text: titleTurn.source } },
  ]);
  return {
    script: { id: 'openstudio-agents', steps: writer.steps },
    changes: writer.changes,
    turns: writer.turns,
  };
}
