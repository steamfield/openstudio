/** The Data step's source and prepared grids, recipe and samples. */

import { sourceIdentityField } from '@openstudio/core/project';
import { type JSX, useImperativeHandle, useMemo, useState } from 'react';
import { applyBatchResult, applyOperationResult } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { Section } from '../../ui';
import { StepFooter } from '../StepFooter';
import { ColumnNotices } from './ColumnNotices';
import { DataGrid } from './DataGrid';
import { DataToolbar } from './DataToolbar';
import { sourceGridColumns } from './grid';
import { PreparedRows } from './PreparedRows';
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

/** The Data step's controls and grids beside recipe and samples; while waiting, omit the table bar, grid, recipe and Proceed. A paste outside a cell opens the import. */
export function DataStep(): JSX.Element {
  const { state, spec, brokenStepRef, reviewRecipeRef } = useEditor();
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
  const waitingFor = state.findDataRequest;
  const waiting = waitingFor !== null;
  usePasteData();

  return (
    <div className="grid h-full min-w-0 grid-cols-desk grid-rows-1">
      <div className="flex min-h-0 min-w-0 flex-col">
        <DataToolbar waiting={waiting} />
        {!waiting && <TableBar />}
        {waitingFor ? (
          <FindingData name={waitingFor.summary.name} />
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
        className="flex min-w-0 flex-col overflow-auto border-line-strong border-l"
      >
        <div className="grow">
          {!waiting && (
            <Section title="Recipe" meta={recipeMeta(project.recipe)} focusRequest={focusRequest}>
              <Recipe />
            </Section>
          )}
          <Section title="Samples">
            <SampleList />
          </Section>
        </div>
        <StepFooter waiting={waiting} />
      </aside>
    </div>
  );
}
