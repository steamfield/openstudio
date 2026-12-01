/** Collects a chart request and shows the session's finished candidate charts. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button as AriaButton, Group } from 'react-aria-components';
import { useEditor } from '../editor/EditorProvider';
import { svgDataUrl } from '../library/ChartThumb';
import { ChartThumbnail } from '../shared/ChartThumbnail';
import { Button, Field, Notice, TextArea, type TextAreaProps } from '../ui';
import type { AssistantSession, AssistantView, ChartCandidate } from './assistant-session';

/** The panel's existing session and its current view, shared with the conversation. */
export interface NewChartSuggestProps {
  view: AssistantView;
  session: AssistantSession;
  onPicked(): void;
}

/** Drawn at about the panel's width, so axes and a legend leave room for the marks. */
const CANDIDATE_THUMBNAIL = { width: 280, height: 160 };

/** Shows a candidate's own chart, using the type sketch when a static thumbnail is unavailable. */
function CandidateThumbnail({ candidate }: { candidate: ChartCandidate }) {
  const spec = candidate.project.spec;
  const svg = useMemo(() => thumbnailFor(spec, CANDIDATE_THUMBNAIL), [spec]);
  const kind = deriveChartType(spec);
  if (svg)
    return (
      <img alt="" src={svgDataUrl(svg)} className="block aspect-[7/4] w-full object-contain" />
    );
  return (
    <span
      role="img"
      aria-hidden="true"
      aria-label={`${kind} chart type sketch`}
      className="block h-20 [&_svg]:size-full"
    >
      <ChartThumbnail kind={kind === 'custom' ? 'arc' : kind} />
    </span>
  );
}

/** Names a candidate by its title and describes it with its caption. */
function CandidateButton({
  candidate,
  disabled,
  onPick,
}: {
  candidate: ChartCandidate;
  disabled: boolean;
  onPick(): void;
}) {
  const id = useId();
  return (
    <AriaButton
      isDisabled={disabled}
      onPress={onPick}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-caption`}
      className="flex cursor-pointer flex-col gap-2 border border-line bg-canvas p-2 text-left text-ink transition-chrome data-hovered:bg-panel data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-muted"
    >
      <CandidateThumbnail candidate={candidate} />
      <span id={`${id}-title`} className="type-body-strong">
        {candidate.title}
      </span>
      <span id={`${id}-caption`} className="type-caption text-muted">
        {candidate.caption}
      </span>
    </AriaButton>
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
    <Group aria-label="Suggested charts" className="flex flex-col gap-2">
      {items.map((candidate, index) => (
        <CandidateButton
          key={`${index}-${candidate.title}`}
          candidate={candidate}
          disabled={disabled}
          onPick={() => onPick(index)}
        />
      ))}
    </Group>
  );
}

/** Sends on Enter while leaving newlines and composition to the text field. */
function SuggestionRequest({
  request,
  onRequest,
  onSuggest,
}: {
  request: string;
  onRequest(value: string): void;
  onSuggest(): void;
}) {
  const keyDown: TextAreaProps['onKeyDown'] = (event) => {
    if (
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    )
      return;
    event.preventDefault();
    onSuggest();
  };
  return (
    <Field
      label="Describe what you want to show"
      hideLabel
      layout="stack"
      help="Enter sends. Shift+Enter starts a new line."
    >
      <TextArea
        label="Describe what you want to show"
        value={request}
        onChange={onRequest}
        onKeyDown={keyDown}
        rows={2}
      />
    </Field>
  );
}

/** Collects the request and describes the current row-sharing setting. */
function SuggestionControls({
  view,
  session,
  request,
  onRequest,
}: Pick<NewChartSuggestProps, 'view' | 'session'> & {
  request: string;
  onRequest(value: string): void;
}) {
  const region = useRef<HTMLDivElement>(null);
  const disabled = view.readOnly || view.running || view.connection.state !== 'connected';
  const canSuggest = !disabled && Boolean(request.trim());
  const suggest = () => {
    if (canSuggest) session.suggestCharts(request);
  };
  const clear = () => {
    session.clearCandidates();
    region.current?.querySelector('textarea')?.focus();
  };
  // The request field is disabled while a suggestion runs, so focus falls to the body; give it back.
  const suggesting = Boolean(view.candidates?.running);
  const wasSuggesting = useRef(suggesting);
  useEffect(() => {
    if (wasSuggesting.current && !suggesting && document.activeElement === document.body)
      region.current?.querySelector('textarea')?.focus();
    wasSuggesting.current = suggesting;
  }, [suggesting]);
  return (
    <div ref={region} className="flex flex-col gap-3">
      <SuggestionRequest request={request} onRequest={onRequest} onSuggest={suggest} />
      <div className="flex flex-wrap gap-2">
        <Button isDisabled={!canSuggest} onPress={suggest}>
          Suggest charts
        </Button>
        {view.candidates && (
          <Button variant="text" isDisabled={view.running} onPress={clear}>
            Clear suggestions
          </Button>
        )}
      </div>
      <p className="type-caption text-muted">
        {view.sendRows ? 'Rows are sent for this chart.' : 'No rows are sent.'} Pick a chart to open
        it in the editor.
      </p>
    </div>
  );
}

/**
 * Renders the Data-step request and picks a finished candidate into Visualize.
 * @throws {Error} Outside an EditorProvider.
 */
export default function NewChartSuggest({ view, session, onPicked }: NewChartSuggestProps) {
  const [request, setRequest] = useState('');
  const headingId = useId();
  const { navigate } = useEditor();
  const candidates = view.candidates;
  function pick(index: number) {
    if (!session.pickCandidate(index)) return;
    navigate({ name: 'visualize', tab: 'chart-type' });
    onPicked();
  }
  return (
    <section
      aria-labelledby={headingId}
      className="flex max-h-1/2 shrink-0 flex-col gap-3 overflow-y-auto border-b border-line-strong p-3"
    >
      <h3 id={headingId} className="type-label-strong text-ink">
        Describe what you want to show
      </h3>
      {view.connection.state === 'connected' ? (
        <SuggestionControls
          view={view}
          session={session}
          request={request}
          onRequest={setRequest}
        />
      ) : (
        <p className="type-body text-muted">Connect a provider to suggest charts.</p>
      )}
      {candidates && (
        <CandidateChoices
          items={candidates.items}
          disabled={view.readOnly || view.running}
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
