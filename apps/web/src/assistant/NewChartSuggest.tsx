/** Collects a chart request and shows the session's finished candidate charts. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { useId, useMemo, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { useEditor } from '../editor/EditorProvider';
import { ChartThumbnail } from '../shared/ChartThumbnail';
import { Button, Notice, TextArea } from '../ui';
import type { AssistantSession, AssistantView, ChartCandidate } from './assistant-session';

/** The panel's existing session and its current view, shared with the conversation. */
export interface NewChartSuggestProps {
  view: AssistantView;
  session: AssistantSession;
}

/** Shows a candidate's own chart, using the type sketch when a static thumbnail is unavailable. */
function CandidateThumbnail({ candidate }: { candidate: ChartCandidate }) {
  const spec = candidate.project.spec;
  const svg = useMemo(() => thumbnailFor(spec), [spec]);
  const kind = deriveChartType(spec);
  const label = `Thumbnail: ${candidate.title}`;
  if (svg)
    return (
      <img
        alt={label}
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
        className="block h-20 w-full object-contain"
      />
    );
  return (
    <span role="img" aria-label={label} className="block h-20 [&_svg]:size-full">
      <ChartThumbnail kind={kind === 'custom' ? 'arc' : kind} />
    </span>
  );
}

/** Lists the finished candidates with their captions and chart previews. */
function CandidateChoices({
  items,
  disabled,
  onPick,
}: {
  items: ChartCandidate[];
  disabled: boolean;
  onPick(index: number): void;
}) {
  if (!items.length) return null;
  return (
    <fieldset aria-label="Suggested charts" className="flex flex-col gap-2">
      {items.map((candidate, index) => (
        <AriaButton
          key={`${index}-${candidate.title}`}
          isDisabled={disabled}
          onPress={() => onPick(index)}
          aria-label={candidate.title}
          className="flex cursor-pointer flex-col gap-2 border border-line bg-canvas p-2 text-left text-ink transition-chrome data-hovered:bg-panel data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-muted"
        >
          <CandidateThumbnail candidate={candidate} />
          <span className="type-body-strong">{candidate.title}</span>
          <span className="type-caption text-muted">{candidate.caption}</span>
        </AriaButton>
      ))}
    </fieldset>
  );
}

/** Collects the request and describes the current row-sharing setting. */
function SuggestionControls({
  view,
  session,
  request,
  onRequest,
}: NewChartSuggestProps & {
  request: string;
  onRequest(value: string): void;
}) {
  const disabled = view.readOnly || view.running || view.connection.state !== 'connected';
  return (
    <>
      <TextArea
        label="Describe what you want to show"
        value={request}
        onChange={onRequest}
        rows={2}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          isDisabled={disabled || !request.trim()}
          onPress={() => session.suggestCharts(request)}
        >
          Suggest charts
        </Button>
        {view.candidates && (
          <Button variant="text" isDisabled={view.running} onPress={session.clearCandidates}>
            Clear suggestions
          </Button>
        )}
      </div>
      <p className="type-caption text-muted">
        {view.sendRows ? 'Rows are sent for this chart.' : 'No rows are sent.'} Pick a chart to open
        it in the editor.
      </p>
    </>
  );
}

/**
 * Renders the Data-step request and picks a finished candidate into Visualize.
 * @throws {Error} Outside an EditorProvider.
 */
export default function NewChartSuggest({ view, session }: NewChartSuggestProps) {
  const [request, setRequest] = useState('');
  const headingId = useId();
  const { navigate } = useEditor();
  const candidates = view.candidates;
  function pick(index: number) {
    if (session.pickCandidate(index)) navigate({ name: 'visualize', tab: 'chart-type' });
  }
  return (
    <section
      aria-labelledby={headingId}
      className="flex max-h-1/2 shrink-0 flex-col gap-3 overflow-y-auto border-b border-line-strong p-3"
    >
      <h3 id={headingId} className="type-headline-small text-ink">
        Describe what you want to show
      </h3>
      <SuggestionControls view={view} session={session} request={request} onRequest={setRequest} />
      {candidates && (
        <CandidateChoices
          items={candidates.items}
          disabled={view.readOnly || view.running || view.connection.state !== 'connected'}
          onPick={pick}
        />
      )}
      {candidates?.running && (
        <output className="type-caption text-muted">Suggesting charts</output>
      )}
      {candidates?.error && <Notice tone="danger" title={candidates.error} />}
    </section>
  );
}
