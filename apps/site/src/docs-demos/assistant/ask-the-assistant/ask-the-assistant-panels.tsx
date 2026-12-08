/** Static transcript fallback: the landing AgentDemo has no docs checkpoint API. */
import { StaticTranscript } from '@steamfield/ui/react/agent-demo';
import type { DemoScript, Step } from '@steamfield/ui/script';
import type { SessionBody } from '../../../components/landing/agents/agent-session';
import {
  AGENTS_LABELS,
  AGENTS_TOOLS,
  renderSessionBody,
} from '../../../components/landing/agents/transcript-parts';
import { WalkthroughHistoryButton } from '../../../demo';
import type { StudioProject } from '../../../lib/studio-demo';
import { LABELS, REFUSAL, REQUESTS } from './ask-the-assistant';
import { candidateProjects, firstReply, highlightReply } from './ask-the-assistant-project';
import type { AssistantUi } from './ask-the-assistant-ui';
export function AssistantPanel({
  ui,
  project,
  undo,
  onUndo,
  onRequest,
  onSend,
  onSuggest,
  onReset,
}: {
  ui: AssistantUi;
  project: StudioProject;
  undo: string | null;
  onReset(): void;
  onUndo(): void;
  onRequest(text: string): void;
  onSend(): void;
  onSuggest(): void;
}) {
  const steps: Step<SessionBody>[] = [];
  const reply = (request: string, changes: string[], text: string) => {
    steps.push({ kind: 'user', text: request });
    steps.push({
      kind: 'tool-call',
      name: 'chartType_choose',
      body: { kind: 'custom', data: { kind: 'changes', changes } },
    });
    steps.push({ kind: 'agent-text', text });
  };
  if (ui.turn === 1)
    reply(REQUESTS[0], firstReply().changes, 'The bars are sorted from largest to smallest.');
  if (ui.turn === 2) reply(REQUESTS[1], highlightReply().changes, 'Amazon is highlighted.');
  if (ui.turn === 3) steps.push({ kind: 'agent-text', text: 'You undid the last reply.' });
  if (ui.turn === 4) steps.push({ kind: 'user', text: REQUESTS[2] });
  if (ui.turn === 5) {
    steps.push({ kind: 'user', text: REQUESTS[3] });
    steps.push({ kind: 'agent-text', text: REFUSAL });
  }
  const script: DemoScript<SessionBody> = { id: 'docs-assistant-transcript', steps };
  return (
    <section aria-label="Assistant" className="p-3 text-caption text-ink">
      <div className="flex items-center justify-between border-b border-line pb-2">
        <h3>Assistant</h3>
        <WalkthroughHistoryButton undo={undo} onUndo={onUndo} />
      </div>
      <p className="py-2 text-muted">Scripted example. Nothing is sent from this page.</p>
      <button type="button" className="demo-option" onClick={onReset}>
        Reset example
      </button>
      <div className="max-h-64 overflow-auto">
        <StaticTranscript
          script={script}
          tools={{ ...AGENTS_TOOLS, chartType_choose: { label: 'What changed' } }}
          labels={AGENTS_LABELS}
          renderToolBody={renderSessionBody}
        />
        {ui.turn >= 4 ? (
          <section aria-label="Suggested charts">
            <h4>Suggested charts</h4>
            {candidateProjects(project).map((candidate) => (
              <figure key={candidate.title} className="border-t border-line py-2">
                <figcaption>{candidate.title}</figcaption>
                <p className="text-muted">{candidate.type} chart</p>
              </figure>
            ))}
          </section>
        ) : null}
      </div>
      <label className="block pt-3">
        {LABELS.request}
        <textarea
          aria-label={LABELS.request}
          className="demo-input"
          value={ui.request}
          onChange={(event) => onRequest(event.target.value)}
        />
      </label>
      <div className="flex gap-2 pt-2">
        <button
          className="demo-option"
          type="button"
          disabled={!ui.request.trim()}
          onClick={onSend}
        >
          {LABELS.send}
        </button>
        <button
          className="demo-option"
          type="button"
          disabled={!ui.request.trim()}
          onClick={onSuggest}
        >
          {LABELS.suggest}
        </button>
      </div>
      {ui.notice ? <output>{ui.notice}</output> : null}
    </section>
  );
}
