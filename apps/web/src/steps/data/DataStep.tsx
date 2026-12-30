/** The Data step's source and prepared grids, recipe and samples. */

import { CHART_TYPE_LABELS } from '@openstudio/core/chart-type';
import { measureSummary } from '@openstudio/core/chart-types/measure';
import { isPendingData } from '@openstudio/core/pending-data';
import { type StudioProject, sourceIdentityField } from '@openstudio/core/project';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { type JSX, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ChartHelp } from '../../assistant/ChartHelp';
import { applyBatchResult, applyOperationResult } from '../../editor/commands/run-operation';
import { useDraftLink } from '../../editor/draft-link';
import { useEditor } from '../../editor/EditorProvider';
import { ResumeFindData, SearchAgain } from '../../opendata/PendingRequestNotice';
import { svgDataUrl } from '../../shared/svg-data-url';
import { Section } from '../../ui';
import { StepFooter } from '../StepFooter';
import { DataSuggestions } from '../visualize/chart-type/Suggestions';
import { ColumnNotices } from './ColumnNotices';
import { DataGrid } from './DataGrid';
import { DataOrigin } from './DataOrigin';
import { DataToolbar } from './DataToolbar';
import { sourceGridColumns } from './grid';
import { PreparedRows } from './PreparedRows';
import { PublishedData } from './PublishedData';
import { recipeMeta } from './preparation';
import { Recipe } from './Recipe';
import { SampleList } from './SampleList';
import { TableBar } from './TableBar';
import { usePasteData } from './usePasteData';

/** The source grid over the present project, with its columns kept while the source is unchanged. */
function SourceGrid(): JSX.Element {
  const { state, apply, commandDeps } = useEditor();
  const project = state.history.present;
  const { source, sourceFields, columns: meta } = project;
  const columns = useMemo(
    () => sourceGridColumns({ source, sourceFields, columns: meta }),
    [source, sourceFields, meta],
  );
  return (
    <DataGrid
      rows={source}
      rowKey={sourceIdentityField(project) ?? ''}
      columns={columns}
      onApply={apply}
      onApplyResult={(call) => applyOperationResult(commandDeps, call)}
      onApplyBatch={(calls, label) => applyBatchResult(commandDeps, calls, { label })}
    />
  );
}

/** Stands in for the empty source grid while the assistant looks for this chart's data. */
function FindingData({ name }: { name: string }): JSX.Element {
  return (
    <div className="flex flex-col gap-2 p-8">
      <h2 className="type-headline-small truncate text-ink" title={`Waiting for data from ${name}`}>
        Waiting for data from {name}
      </h2>
      <p className="type-body-large max-w-measure text-ink-2">
        Describe the data you need in the assistant panel. When you use its data plan, the rows
        appear here. To use your own data instead, paste a table or choose Import data.
      </p>
    </div>
  );
}

/** Show the finished chart's assignment even when its drawing exceeds the thumbnail budget. */
function CurrentChart({ project }: { project: StudioProject }): JSX.Element {
  const { spec, chartType } = project;
  const summary = useMemo(() => measureSummary(project), [project]);
  const drawing = useMemo(() => {
    // OpenChart drops category names below 200px tall. Keep them beside the values.
    const svg = thumbnailFor(spec, { width: 300, height: 200 });
    return svg && svgDataUrl(svg);
  }, [spec]);
  const kind = CHART_TYPE_LABELS[chartType];
  return (
    <figure aria-label="Current chart" className="grid gap-2 p-3">
      <figcaption className="type-body-strong wrap-anywhere">{summary ?? kind}</figcaption>
      {drawing && (
        <img alt={kind} src={drawing} className="block aspect-[3/2] w-full object-contain" />
      )}
    </figure>
  );
}

/** The Data grids beside the current chart, recipe and separate samples. */
export function DataStep(): JSX.Element {
  const {
    state,
    pendingSearch: offer,
    spec,
    hasData,
    stalePreparation,
    brokenStepRef,
    reviewRecipeRef,
  } = useEditor();
  const dataRef = useRef<HTMLFieldSetElement>(null);
  const [showPublished, setShowPublished] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  useImperativeHandle(reviewRecipeRef, () => () => setReviewing(true), []);
  const focusRequest = useMemo(
    () =>
      reviewing
        ? { key: 'broken-step', target: brokenStepRef, onHandled: () => setReviewing(false) }
        : undefined,
    [reviewing, brokenStepRef],
  );
  const project = state.history.present;
  const href = useDraftLink();
  const waitingFor = state.findDataRequest;
  const waiting = waitingFor !== null || isPendingData(project);
  usePasteData();

  return (
    <div className="grid h-full min-w-0 grid-cols-desk grid-rows-1">
      <div className="flex min-h-0 min-w-0 flex-col">
        <DataToolbar waiting={waiting} openPublishedData={() => setShowPublished(true)} />
        {!waiting && <TableBar />}
        {waiting && state.access === 'viewer' ? (
          <SearchAgain />
        ) : waitingFor ? (
          <FindingData name={waitingFor.summary.name} />
        ) : offer ? (
          <ResumeFindData
            request={offer.request}
            onResume={offer.resume}
            onDiscard={offer.discard}
          />
        ) : waiting ? (
          <SearchAgain href={href ?? undefined} />
        ) : state.dataView === 'source' ? (
          <>
            <ColumnNotices />
            <SourceGrid />
          </>
        ) : (
          <PreparedRows spec={spec} />
        )}
      </div>
      <aside
        aria-label="Recipe and samples"
        className="flex min-w-0 flex-col border-line-strong border-l"
      >
        <div className="min-h-0 grow overflow-auto">
          {!waiting && hasData && !stalePreparation && (
            <>
              <CurrentChart project={project} />
              <DataSuggestions />
              {state.access !== 'viewer' && <ChartHelp />}
            </>
          )}
          {!waiting && (
            <Section title="Recipe" meta={recipeMeta(project.recipe)} focusRequest={focusRequest}>
              <Recipe />
            </Section>
          )}
          {!waiting && (
            <Section
              title="Published data as CSV"
              defaultExpanded={false}
              focusRequest={
                showPublished
                  ? { key: 'published', target: dataRef, onHandled: () => setShowPublished(false) }
                  : undefined
              }
            >
              <PublishedData dataRef={dataRef} />
            </Section>
          )}
          {!waiting && project.dataOrigin && (
            <Section title="Data source" defaultExpanded={false}>
              <DataOrigin project={project} accepted={state.assistant?.acceptedPublicSource} />
            </Section>
          )}
          <Section
            key={waiting ? 'waiting' : 'loaded'}
            title="Open a separate sample"
            defaultExpanded={waiting}
          >
            <p className="type-caption text-muted">
              Each sample opens a new chart with example data.
            </p>
            <SampleList />
          </Section>
        </div>
        <StepFooter waiting={waiting} />
      </aside>
    </div>
  );
}
