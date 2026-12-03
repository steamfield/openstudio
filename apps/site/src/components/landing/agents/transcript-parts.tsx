/**
 * How the agents demo's transcript reads and paces: its timing, the words on its controls and
 * messages, the label each tool call's card shows, and the custom tool bodies,
 * which draw the data plan and the editor's list of what changed. Shared by the
 * live AgentDemo and the StaticTranscript fallback so both read the same.
 */
import type {
  AgentDemoLabels,
  ToolCallContext,
  ToolRegistry,
} from '@steamfield/ui/react/agent-demo';
import type { Timing } from '@steamfield/ui/sequencer';
import type { ReactNode } from 'react';
import type { SessionBody } from './agent-session';
import { PICK_CHART_TOOL, USE_DATA_TOOL } from './agent-session';

/**
 * Quicker tool calls and pauses than the chat preset: the reader is watching the
 * chart, so the first one arrives in about nine seconds instead of twelve.
 */
export const AGENTS_TIMING: Partial<Timing<SessionBody>> = {
  toolMs: () => 650,
  gapMs: [300, 500],
  readMs: [700, 1000],
};

/** The demo's own words where the package's defaults say "agent". */
export const AGENTS_LABELS: Partial<AgentDemoLabels> = {
  agent: 'Assistant',
  transcript: 'Assistant session',
  idleStatus: 'A scripted assistant session.',
  completeStatus: 'The session has finished.',
  placeholder: 'Ask the assistant',
  jumpToTurn: 'Jump to turn',
};

/**
 * Card labels for the search tools, the suggestions and the reader's presses. The assistant's
 * chart tools keep the names the model calls them by, such as `text_set`.
 */
export const AGENTS_TOOLS: ToolRegistry = {
  find_datasets: { label: 'Searched OpenData', runningLabel: 'Searching OpenData' },
  preview_query: { label: 'Previewed the query', runningLabel: 'Previewing the query' },
  propose_data: { label: 'Data plan', runningLabel: 'Checking the data plan' },
  [USE_DATA_TOOL]: { label: 'Used this data', runningLabel: 'Using this data' },
  start_candidate: { label: 'Suggested a chart', runningLabel: 'Suggesting a chart' },
  [PICK_CHART_TOOL]: { label: 'Picked this chart', runningLabel: 'Picking this chart' },
  chartType_choose: { label: 'chartType_choose' },
  annotation_add: { label: 'annotation_add' },
  colors_setHighlight: { label: 'colors_setHighlight' },
  text_set: { label: 'text_set' },
};

/** The data plan the reader reviews before pressing "Use this data". */
function DataPlan({ plan }: { plan: Extract<SessionBody, { kind: 'plan' }> }) {
  return (
    <section className="agents-plan" aria-label="Data plan">
      <p className="agents-plan-title">{plan.title}</p>
      <p>{plan.description}</p>
      <p className="agents-plan-size">
        {plan.rows} rows, {plan.columns} columns
      </p>
    </section>
  );
}

/** Each change a tool call made, by the label the editor's Undo history records. */
function ChangeList({ changes }: { changes: readonly string[] }) {
  return (
    <ul className="agents-changes" aria-label="What changed">
      {changes.map((change) => (
        <li key={change}>{change}</li>
      ))}
    </ul>
  );
}

/** Draws a custom tool body; any other body keeps the package's own rendering. */
export function renderSessionBody({ step }: ToolCallContext<SessionBody>): ReactNode {
  if (step.body?.kind !== 'custom') return undefined;
  const { data } = step.body;
  return data.kind === 'plan' ? <DataPlan plan={data} /> : <ChangeList changes={data.changes} />;
}
