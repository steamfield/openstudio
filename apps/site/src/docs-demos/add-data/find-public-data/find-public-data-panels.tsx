/** W4's search crop and assistant transcript share the walkthrough's one player. */

import type { ToolCallContext } from '@steamfield/ui/react/agent-demo';
import { StaticTranscript } from '@steamfield/ui/react/agent-demo';
import type { MouseEvent } from 'react';
import {
  buildAgentSession,
  type SessionBody,
} from '../../../components/landing/agents/agent-session';
import {
  AGENTS_LABELS,
  AGENTS_TOOLS,
  renderSessionBody,
} from '../../../components/landing/agents/transcript-parts';
import {
  DatasetDetail,
  InspectorPanel,
  SearchPanel,
  WalkthroughHistoryButton,
} from '../../../demo';
import { outlineQuery } from '../../../lib/studio-data';
import type { FindPublicDataUi } from './find-public-data-ui';
import { DATASET, PROPOSAL, QUERY, REQUEST, RESULT } from './fixture';
import '../../../components/landing/agents/agents.css';

/** Same outline items DataPlanCard shows for the recorded SQL. */
const outline = outlineQuery(PROPOSAL.sql, PROPOSAL.params);
const SHAPING = [
  ...outline.filters,
  ...outline.grouping.map((item) => `Grouped by ${item}`),
  ...outline.ordering.map((item) => `Sorted by ${item}`),
  ...(outline.limit === undefined ? [] : [`First ${outline.limit} rows`]),
];

const NEW_CHART_HREF = '/app/#/new';
const firstTurn = buildAgentSession().script;
/** The landing engine's first turn, cropped to the request, plan and reply. Search is already shown in chapters 1–4. */
const transcript = {
  ...firstTurn,
  steps: firstTurn.steps
    .slice(0, 5)
    .filter((step) => step.kind !== 'tool-call' || step.name === 'propose_data'),
};
export type FindPublicDataPanelProps = {
  ui: FindPublicDataUi;
  imported: boolean;
  undo: string | null;
  onReset: () => void;
  onQuery: (text: string) => void;
  onSearch: () => void;
  onSelect: () => void;
  onDataset: () => void;
  onRequest: (text: string) => void;
  onSend: () => void;
  onUse: () => void;
  onUndo: () => void;
  notice: string | null;
};
export function FindPublicDataPanel(props: FindPublicDataPanelProps) {
  const { ui } = props;
  const body = (context: ToolCallContext<SessionBody>) => (
    <div className="font-sans">
      {renderSessionBody(context)}
      {context.step.body?.kind === 'custom' && context.step.body.data.kind === 'plan' ? (
        <>
          <div className="demo-hint">
            <h4>How it was shaped</h4>
            <ul>
              {SHAPING.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <table aria-label="First 8 rows" className="w-full text-left text-caption">
            <thead>
              <tr>
                {RESULT.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {RESULT.rows.slice(0, 8).map((row) => (
                <tr key={row.join('-')}>
                  {row.map((value, index) => (
                    <td key={RESULT.columns[index]}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {props.imported ? (
            <p className="demo-hint">Used this data</p>
          ) : (
            <button type="button" className="demo-option" onClick={props.onUse}>
              Use this data
            </button>
          )}
        </>
      ) : null}
    </div>
  );
  return (
    <div className="find-public-data-panel">
      <InspectorPanel title="Editor">
        <a
          href={NEW_CHART_HREF}
          onClick={(event: MouseEvent) => {
            event.preventDefault();
            props.onReset();
          }}
        >
          New chart
        </a>
        {ui.screen === 'assistant' ? (
          <>
            <h3 className="demo-label">Assistant</h3>
            {ui.transcript ? (
              <div className="agents-demo m-0!">
                <StaticTranscript
                  script={transcript}
                  tools={AGENTS_TOOLS}
                  labels={AGENTS_LABELS}
                  renderToolBody={body}
                />
              </div>
            ) : (
              <p className="demo-hint">
                The assistant queries this dataset into one table for your chart. Say what to
                measure, for which places or groups, and over what period. You choose the chart
                after.
              </p>
            )}
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                props.onSend();
              }}
            >
              <label className="demo-label">
                Request
                <textarea
                  aria-label="Request"
                  data-field="request"
                  className="demo-paste-box mt-2"
                  rows={2}
                  value={ui.request}
                  onChange={(event) => props.onRequest(event.target.value)}
                />
              </label>
              <button
                type="submit"
                aria-label="Send"
                className="demo-option justify-self-start"
                disabled={!ui.request.trim()}
              >
                Send
              </button>
            </form>
            <WalkthroughHistoryButton undo={props.undo} onUndo={props.onUndo} />
          </>
        ) : ui.screen === 'detail' ? (
          <DatasetDetail dataset={DATASET} onUse={props.onDataset} />
        ) : (
          <SearchPanel
            query={ui.query}
            onQuery={props.onQuery}
            onSearch={props.onSearch}
            results={ui.screen === 'results' ? [DATASET] : []}
            selected={DATASET.ref}
            onSelect={props.onSelect}
          />
        )}
        {props.notice ? <output className="demo-hint">{props.notice}</output> : null}
        <p className="demo-hint">Recorded example. Nothing is sent from this page.</p>
      </InspectorPanel>
    </div>
  );
}
export const SAMPLE_NOTICE = `This demo uses its recorded search and request. Try your own question in the editor.`;
export function isSampleQuery(text: string) {
  return text.trim() === QUERY;
}
export function isSampleRequest(text: string) {
  return text.trim() === REQUEST;
}
