/** The public-data plan an author reviews before importing. */

import { tableProject } from '@openstudio/core/new-chart';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { datasetPageUrl } from '@openstudio/core/opendata/query-origin';
import type { QueryOutline } from '@openstudio/core/opendata/query-outline';
import { type PeriodFact, sourceFacts } from '@openstudio/core/opendata/source-facts';
import { tokenize } from '@openstudio/core/opendata/sql-tokens';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { type ReactNode, type Ref, useMemo } from 'react';
import { OPERATION_CONTEXT } from '../editor/commands/run-operation';
import { useEditor } from '../editor/EditorProvider';
import { SHOW_QUERY_COPY, VIEW_OPENDATA_COPY } from '../opendata/copy';
import { SourceFacts } from '../opendata/SourceFacts';
import { sandboxUrl } from '../opendata/sandbox-link';
import { measureCopy } from '../opendata/source-facts-copy';
import type { ProposedData } from '../opendata/tools';
import { updatedDate } from '../opendata/updated-date';
import { Button, CodeBlock, DataTable, Disclosure } from '../ui';
import { DATA_LIMITATION_COPY, DATA_SHAPING_COPY, PLAN_PROVENANCE_COPY } from './assistant-copy';
import type { DataReview, ReviewedOption } from './data-review';
import { resultCounts } from './data-review-copy';

/** The proposed data and its import action. */
export interface DataPlanCardProps {
  proposed: ProposedData;
  outline: QueryOutline;
  /** The compatibility review, whose first option gives the facts for the chart after import. */
  review?: DataReview;
  /** The import controls. */
  children: ReactNode;
  heading?: Ref<HTMLHeadingElement>;
  busy: boolean;
}

interface EvidenceProps {
  proposed: ProposedData;
  outline: QueryOutline;
  review?: DataReview;
}

function PreviewRows({ proposed }: { proposed: ProposedData }) {
  const { result } = proposed;
  return (
    <DataTable
      aria-label="First 8 rows"
      compact
      columns={result.columns.map((label, index) => ({
        id: String(index),
        label,
        numeric: proposed.imported.fields[label] === 'number',
      }))}
      rows={result.rows.slice(0, 8)}
      rowId={(_, index) => `row-${index}`}
      cell={(row, column) => {
        const value = row[Number(column.id)];
        return value == null
          ? ''
          : typeof value === 'object'
            ? JSON.stringify(value)
            : String(value);
      }}
    />
  );
}

function Shaping({ outline, filter }: { outline: QueryOutline; filter: PeriodFact }) {
  const filters = outline.filters.filter((item) => {
    if (filter.kind === 'unavailable') return true;
    const [first] = tokenize(item);
    const name = first?.kind === 'quoted' ? first.text.slice(1, -1) : first?.text;
    return name?.toLowerCase() !== filter.field.toLowerCase();
  });
  const shaped = [
    ...filters,
    ...outline.grouping.map((item) => `Grouped by ${item}`),
    ...outline.ordering.map((item) => `Sorted by ${item}`),
    ...(outline.limit === undefined ? [] : [`First ${outline.limit} rows`]),
  ];
  if (!shaped.length && outline.filters.length) return null;
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3">
      <h4 className="type-body-strong">{DATA_SHAPING_COPY}</h4>
      {shaped.length === 0 ? (
        <p className="type-body text-ink-2">Taken as is</p>
      ) : (
        <ul className="type-body text-ink-2">
          {shaped.map((item, index) => (
            <li key={`${index}:${item}`}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Evidence({
  proposed,
  outline,
  project,
  review,
}: EvidenceProps & { project: StudioProject }) {
  const { proposal, dataset } = proposed;
  // The live result and its query arrived together. Saved charts need a member match instead.
  const facts = useMemo(() => sourceFacts(project, { accepted: true }), [project]);
  const measure = useMemo(() => measureCopy(project), [project]);
  if (!facts) return null;
  const inScope = review?.scope?.some(
    (note) => note.kind === 'measure' && !note.changed && note.text === measure,
  );
  const agency =
    dataset?.agency || (dataset?.provider ?? proposal.dataset.split('/')[0]).toUpperCase();
  return (
    <>
      <div className="border-t border-line pt-3">
        <SourceFacts facts={facts} measure={inScope ? undefined : measure} agency={agency}>
          <p>{dataset?.name ?? proposal.dataset}</p>
          {dataset?.period && <p>{dataset.period}</p>}
          {dataset?.lastUpdated && <p>Updated {updatedDate(dataset.lastUpdated)}</p>}
          <div>
            <Button
              variant="text"
              href={dataset?.pageUrl ?? datasetPageUrl(proposal.dataset)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {VIEW_OPENDATA_COPY}
            </Button>
          </div>
        </SourceFacts>
      </div>
      <Shaping outline={outline} filter={facts.filter} />
    </>
  );
}

function ReviewedEvidence({ option, ...props }: EvidenceProps & { option: ReviewedOption }) {
  const { state } = useEditor();
  const current = state.history.present;
  const preview = useMemo(
    () => applyOperations(current, option.calls, OPERATION_CONTEXT),
    [current, option],
  );
  if (!preview.ok) {
    if (preview.reason === 'unexpected')
      console.error(preview.cause instanceof Error ? preview.cause.name : typeof preview.cause);
    return <p className="type-body">{preview.message}</p>;
  }
  return <Evidence {...props} project={preview.project} />;
}

function PlanEvidence(props: EvidenceProps) {
  const { review, proposed } = props;
  const option = review?.options[0];
  if (option && review.status !== 'stale') return <ReviewedEvidence {...props} option={option} />;
  // Even a refused or stale review can describe the result as returned by OpenData.
  const { input } = openDataImportCall(proposed, {
    pageUrl: datasetPageUrl(proposed.proposal.dataset),
    retrievedAt: proposed.retrievedAt,
  });
  const project = { ...tableProject(proposed.imported), dataOrigin: input.origin };
  return <Evidence {...props} project={project} />;
}

function QueryDetails({ proposal }: Pick<ProposedData, 'proposal'>) {
  const { sql, params } = proposal;
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <Disclosure label={SHOW_QUERY_COPY}>
        <div className="flex flex-col gap-2">
          <CodeBlock
            title="Query"
            code={sql}
            language="sql"
            action={{ label: 'Open in OpenData', href: sandboxUrl(sql, params) }}
          />
          {params.length > 0 && (
            <CodeBlock title="Parameters" code={JSON.stringify(params)} language="json" />
          )}
        </div>
      </Disclosure>
      <p className="type-caption text-muted">{PLAN_PROVENANCE_COPY}</p>
    </div>
  );
}

/**
 * Shows the complete plan for review before importing its rows.
 * @throws Error when reviewing editor operations outside the editor.
 */
export function DataPlanCard({
  proposed,
  outline,
  review,
  children,
  heading,
  busy,
}: DataPlanCardProps) {
  const { proposal, result, dataset } = proposed;
  return (
    <section
      aria-label="Data plan"
      aria-busy={busy}
      className="flex flex-col gap-3 border-t border-line-strong p-3"
    >
      <h3 ref={heading} tabIndex={-1} className="type-heading text-ink focus-visible:focus-ring">
        {proposal.title}
      </h3>
      <p className="type-body text-ink-2">{proposal.description}</p>
      <p className="type-caption text-muted">{resultCounts(proposed)}</p>
      <p className="type-caption text-muted">
        {result.truncated === false
          ? 'All query rows received'
          : result.truncated
            ? 'Partial result'
            : 'Completeness unknown'}
      </p>
      {children}
      <PreviewRows proposed={proposed} />
      <PlanEvidence proposed={proposed} outline={outline} review={review} />
      {dataset?.limitations[0] && (
        <div className="flex flex-col gap-1">
          <h4 className="type-body-strong">{DATA_LIMITATION_COPY}</h4>
          <p className="type-body text-ink-2">{dataset.limitations[0]}</p>
        </div>
      )}
      <QueryDetails proposal={proposal} />
    </section>
  );
}
