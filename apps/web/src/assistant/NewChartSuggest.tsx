/** Shows the session's suggested charts and their status. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { useId, useMemo } from 'react';
import { Button as AriaButton, Group } from 'react-aria-components';
import { useEditor } from '../editor/EditorProvider';
import { svgDataUrl } from '../library/ChartThumb';
import { ChartThumbnail } from '../shared/ChartThumbnail';
import { Button, Notice } from '../ui';
import type { AssistantSession, AssistantView, ChartCandidate } from './assistant-session';

/** The panel's existing session and its current view, shared with the conversation. */
export interface NewChartSuggestProps {
  view: AssistantView;
  session: AssistantSession;
  onPicked(): void;
  onClear(): void;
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
      <ChartThumbnail kind={kind === 'custom' ? 'arc' : kind} colored />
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
      className="grid grid-cols-2 cursor-pointer items-center gap-3 border border-line bg-canvas p-2 text-left text-ink transition-chrome data-hovered:bg-panel data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-muted data-disabled:[&_svg]:opacity-50 data-disabled:[&_svg]:grayscale"
    >
      <CandidateThumbnail candidate={candidate} />
      <span className="flex min-w-0 flex-col gap-1">
        <span id={`${id}-title`} className="type-body-strong">
          {candidate.title}
        </span>
        <span id={`${id}-caption`} className="type-caption text-muted">
          {candidate.caption}
        </span>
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

/**
 * Renders suggested charts and picks a finished candidate into Visualize.
 * @throws {Error} Outside an EditorProvider.
 */
export default function NewChartSuggest({
  view,
  session,
  onPicked,
  onClear,
}: NewChartSuggestProps) {
  const { navigate } = useEditor();
  const candidates = view.candidates;
  function pick(index: number) {
    if (!session.pickCandidate(index)) return;
    navigate({ name: 'visualize', tab: 'chart-type' });
    onPicked();
  }
  if (!candidates) return null;
  return (
    <section
      aria-label="Chart suggestions"
      className="flex max-h-1/2 shrink-0 flex-col gap-3 overflow-y-auto p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="type-label-strong text-ink">Suggested charts</p>
        <Button
          variant="text"
          isDisabled={view.running}
          onPress={() => {
            session.clearCandidates();
            onClear();
          }}
        >
          Clear suggestions
        </Button>
      </div>
      {view.connection.state !== 'connected' && (
        <p className="type-body text-muted">Connect a provider to suggest charts.</p>
      )}
      <CandidateChoices
        items={candidates.items}
        disabled={view.readOnly || view.running}
        onPick={pick}
      />
      {candidates.items.length > 0 && (
        <p className="type-caption text-muted">Pick a chart to open it in the editor.</p>
      )}
      {candidates.running && <output className="type-caption text-muted">Suggesting charts</output>}
      {candidates.error && <Notice tone="danger" title={candidates.error} />}
    </section>
  );
}
