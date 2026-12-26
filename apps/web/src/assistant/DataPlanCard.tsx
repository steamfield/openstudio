/** The public-data plan an author reviews before importing. */

import { datasetPageUrl } from '@openstudio/core/opendata/query-origin';
import type { QueryOutline } from '@openstudio/core/opendata/query-outline';
import { SHOW_QUERY_COPY, VIEW_OPENDATA_COPY } from '../opendata/copy';
import { sandboxUrl } from '../opendata/sandbox-link';
import type { ProposedData } from '../opendata/tools';
import { updatedDate } from '../opendata/updated-date';
import { Button, CodeBlock, DataTable, Disclosure } from '../ui';
import {
  DATA_LIMITATION_COPY,
  DATA_SHAPING_COPY,
  PLAN_PROVENANCE_COPY,
  USE_DATA_COPY,
} from './assistant-copy';

/** The proposed data and its import action. */
export interface DataPlanCardProps {
  proposed: ProposedData;
  outline: QueryOutline;
  onUse(): void;
  busy: boolean;
  primary?: boolean;
}

/** Shows the complete plan for review before importing its rows. */
export function DataPlanCard({
  proposed,
  outline,
  onUse,
  busy,
  primary = true,
}: DataPlanCardProps) {
  const { proposal, result, dataset } = proposed;
  const { sql, params } = proposal;
  const shaped = [
    ...outline.filters,
    ...outline.grouping.map((item) => `Grouped by ${item}`),
    ...outline.ordering.map((item) => `Sorted by ${item}`),
    ...(outline.limit === undefined ? [] : [`First ${outline.limit} rows`]),
  ];
  return (
    <section
      aria-label="Data plan"
      aria-busy={busy}
      className="flex flex-col gap-3 border-t border-line-strong p-3"
    >
      <h3 className="type-heading text-ink">{proposal.title}</h3>
      <p className="type-body text-ink-2">{proposal.description}</p>
      <p className="type-caption text-muted">
        {result.rows.length.toLocaleString('en-US')} {result.rows.length === 1 ? 'row' : 'rows'} ·{' '}
        {result.columns.length} {result.columns.length === 1 ? 'column' : 'columns'}
      </p>
      <p className="type-caption text-muted">
        {result.truncated === false ? 'Reported as complete' : 'Completeness unknown'}
      </p>
      <DataTable
        aria-label="First 8 rows"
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
      <div className="flex flex-col gap-1 border-t border-line pt-3 type-caption text-muted">
        <p>
          Source:{' '}
          {dataset?.agency ??
            dataset?.provider.toUpperCase() ??
            proposal.dataset.split('/')[0].toUpperCase()}
        </p>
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
      </div>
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
      {dataset?.limitations[0] && (
        <div className="flex flex-col gap-1">
          <h4 className="type-body-strong">{DATA_LIMITATION_COPY}</h4>
          <p className="type-body text-ink-2">{dataset.limitations[0]}</p>
        </div>
      )}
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
      <div>
        <Button variant={primary ? 'primary' : 'secondary'} onPress={onUse} isDisabled={busy}>
          {USE_DATA_COPY}
        </Button>
      </div>
    </section>
  );
}
