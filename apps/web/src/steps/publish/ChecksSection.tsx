/** Shows design checks in the Publish inspector. */

import type { DesignDiagnostic, SpecPatch, TableSpec } from '@opendata-ai/openchart-core';
import { coverageSentence, type MapDataReading } from '@openstudio/core/geography/map-data';
import { cut } from '@openstudio/core/geography/wording';
import { tableOf } from '@openstudio/core/spec-kind';
import { starterTitleWarning } from '@openstudio/core/starter-title';
import { type JSX, useId } from 'react';
import { useKeyPresent } from '../../assistant/key-present';
import { useEditor } from '../../editor/EditorProvider';
import { selectChecksPause } from '../../editor/state/selectors';
import { Button, Section, type SectionProps } from '../../ui';
import { checkContext, checkMessage } from './checks';
import { useImageLinkCheck } from './useImageLinkCheck';

/** Props for {@link ChecksSection}. @throws Never. */
export interface ChecksSectionProps {
  focusRequest?: SectionProps['focusRequest'];
  /** The checks the preview reported. */
  diagnostics: DesignDiagnostic[];
  /** How many of them failed. */
  failedChecks: number;
  /** Opens the fix dialog for a check's patch. */
  onPreview(patch: SpecPatch): void;
  /** Shows advice to replace the chart's generated alt text. */
  automaticAltText: boolean;
  /** Opens Annotate to write alt text. */
  onOpenAnnotate(): void;
}

/** Props for {@link CheckRow}. */
interface CheckRowProps {
  /** Whether a key is available and this tab can author a request. */
  canAsk: boolean;
  /** Puts this check's sentence in the assistant composer. */
  onAsk(message: string): void;
  /** What the check found. */
  message: string;
  /** The check's severity and origin line. */
  context: string;
  /** The patch that fixes it, when it has one. */
  fix?: SpecPatch;
  /** Opens the fix dialog for `fix`. */
  onPreview?(patch: SpecPatch): void;
  onOpenAnnotate?(): void;
}

/** One check: its message, its context line and a Preview fix button when it has a fix. */
function CheckRow({
  message,
  context,
  fix,
  onPreview,
  onOpenAnnotate,
  canAsk,
  onAsk,
}: CheckRowProps): JSX.Element {
  const messageId = useId();
  return (
    <li className="grid gap-0.5 border-t border-line py-2 first:border-t-0 first:pt-0">
      <p id={messageId} className="type-body text-ink">
        {message}
      </p>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="type-caption flex-1 text-muted">{context}</span>
        {fix && onPreview && (
          <Button variant="text" onPress={() => onPreview(fix)}>
            Preview fix
          </Button>
        )}
        {onOpenAnnotate && (
          <Button variant="text" onPress={onOpenAnnotate}>
            Open Annotate
          </Button>
        )}
        {canAsk && (
          <Button variant="text" aria-describedby={messageId} onPress={() => onAsk(message)}>
            Fix with assistant
          </Button>
        )}
      </div>
    </li>
  );
}

/** Props for {@link CheckList}. */
interface CheckListProps extends Pick<CheckRowProps, 'canAsk' | 'onAsk'> {
  /** The checks the preview reported. */
  diagnostics: DesignDiagnostic[];
  /** The warnings for image links that do not load, listed after the engine's checks. */
  imageMessages: string[];
  /** Opens the fix dialog for a check's patch. */
  onPreview(patch: SpecPatch): void;
  /** Shows advice to replace the chart's generated alt text. */
  automaticAltText: boolean;
  /** Opens Annotate to write alt text. */
  onOpenAnnotate(): void;
}

/** The engine's checks then the image warnings, or the empty state when there are none of either. */
function CheckList({
  diagnostics,
  imageMessages,
  onPreview,
  automaticAltText,
  onOpenAnnotate,
  canAsk,
  onAsk,
}: CheckListProps): JSX.Element {
  const { spec, dispatch } = useEditor();
  const warning = starterTitleWarning(spec);
  if (diagnostics.length === 0 && imageMessages.length === 0 && !automaticAltText && !warning)
    return (
      <p className="type-body text-ink-2">
        No issues found by the available checks. Review the chart with your readers before
        publishing.
      </p>
    );
  return (
    <ul className="grid gap-0">
      {warning && (
        <li className="grid justify-items-start gap-1 pb-2">
          <p className="type-body text-ink">{warning.message}</p>
          <Button
            variant="text"
            onPress={() => {
              dispatch({ type: 'titleReviewRequested' });
              onOpenAnnotate();
            }}
          >
            Edit chart title
          </Button>
        </li>
      )}
      {diagnostics.map((item, index) => (
        <CheckRow
          key={`${item.code}:${index}`}
          message={checkMessage(item)}
          context={checkContext(item)}
          fix={item.fix}
          onPreview={onPreview}
          canAsk={canAsk}
          onAsk={onAsk}
        />
      ))}
      {imageMessages.map((message) => (
        <CheckRow
          key={message}
          message={message}
          context="warning · table"
          canAsk={canAsk}
          onAsk={onAsk}
        />
      ))}
      {automaticAltText && (
        <CheckRow
          message="Alt text is automatic. Write one in Annotate."
          context="Advice"
          onOpenAnnotate={onOpenAnnotate}
          canAsk={canAsk}
          onAsk={onAsk}
        />
      )}
    </ul>
  );
}

/** The check list for a table, which also checks the table's image links. */
function TableCheckList({
  table,
  diagnostics,
  onPreview,
  automaticAltText,
  onOpenAnnotate,
  canAsk,
  onAsk,
}: Omit<CheckListProps, 'imageMessages'> & { table: TableSpec }): JSX.Element {
  const imageMessages = useImageLinkCheck(table);
  return (
    <CheckList
      diagnostics={diagnostics}
      imageMessages={imageMessages}
      onPreview={onPreview}
      automaticAltText={automaticAltText}
      onOpenAnnotate={onOpenAnnotate}
      canAsk={canAsk}
      onAsk={onAsk}
    />
  );
}

/** Report the joined map data independently of the renderer's visual diagnostics. */
function MapChecks({ reading }: { reading: MapDataReading | 'pending' }) {
  const { dispatch, navigate } = useEditor();
  if (reading === 'pending')
    return (
      <p className="type-body text-ink-2">
        Map checks need the boundaries. Use Try again on the map.
      </p>
    );
  const { report, coverage, issues } = reading;
  return (
    <>
      {coverage && <p className="type-body-strong text-ink">{coverageSentence(coverage)}</p>}
      {issues.map(({ code, message }) => {
        const duplicate = code === 'duplicate-region' || code === 'several-rows-per-place';
        const place = report?.unmatched[0]?.place;
        const name = report?.duplicates[0]?.name;
        const group = duplicate
          ? 'Several rows'
          : report?.unmatched.length
            ? 'Not matched'
            : 'Matches two regions';
        const label = duplicate
          ? name && report?.duplicates.length === 1
            ? `Review ${cut(name, 32)}`
            : 'Review repeated places'
          : code === 'partly-matched' && place
            ? `Match ${cut(place, 32)}`
            : 'Review places';
        return (
          <div
            key={code}
            className="type-body grid justify-items-start gap-1 border-t border-line pt-2 wrap-anywhere text-ink-2"
          >
            <p>
              {code === 'partly-matched' &&
              place &&
              report?.unmatched.length === 1 &&
              !report.ambiguous.length
                ? `No region matches “${cut(place, 48)}”.`
                : message}
            </p>
            {(duplicate || code === 'partly-matched') && (
              <Button
                variant="text"
                wrap
                onPress={() => {
                  dispatch({ type: 'mapReviewRequested', group });
                  navigate({ name: 'visualize', tab: 'refine' });
                }}
              >
                {label}
              </Button>
            )}
          </div>
        );
      })}
    </>
  );
}

/** The checks section. @throws Never. */
export function ChecksSection({
  focusRequest,
  diagnostics,
  failedChecks,
  onPreview,
  automaticAltText,
  onOpenAnnotate,
}: ChecksSectionProps): JSX.Element {
  const { spec, state, dispatch, stalePreparation, mapChecks } = useEditor();
  const keyPresent = useKeyPresent();
  const canAsk = keyPresent && state.access !== 'viewer';
  const onAsk = (message: string) =>
    dispatch({ type: 'assistantRequested', text: message, checks: [message] });
  const pause = selectChecksPause(state.history.present, stalePreparation);
  if (pause)
    return (
      <section aria-label="Checks">
        <Section title="Checks" defaultExpanded={false} focusRequest={focusRequest} meta="Paused">
          <p className="type-body text-ink-2">{pause}</p>
        </Section>
      </section>
    );
  const table = tableOf(spec);
  return (
    <section aria-label="Checks">
      <Section
        title="Checks"
        defaultExpanded={false}
        focusRequest={focusRequest}
        meta={
          state.social.enabled
            ? `Devices · ${state.width} px`
            : mapChecks === 'pending'
              ? 'Incomplete'
              : `${failedChecks} open`
        }
      >
        <p className="type-caption text-muted">
          Checks explain measurable issues. They never rewrite your finding.
        </p>
        {mapChecks && <MapChecks reading={mapChecks} />}
        {table ? (
          <TableCheckList
            table={table}
            diagnostics={diagnostics}
            onPreview={onPreview}
            automaticAltText={automaticAltText}
            onOpenAnnotate={onOpenAnnotate}
            canAsk={canAsk}
            onAsk={onAsk}
          />
        ) : (
          <CheckList
            diagnostics={diagnostics}
            imageMessages={[]}
            onPreview={onPreview}
            automaticAltText={automaticAltText}
            onOpenAnnotate={onOpenAnnotate}
            canAsk={canAsk}
            onAsk={onAsk}
          />
        )}
      </Section>
    </section>
  );
}
