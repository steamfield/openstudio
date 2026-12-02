/** The public-data plan an author reviews before importing. */
import type { QueryOutline } from '@openstudio/core/opendata/query-outline';
import { useState } from 'react';
import { updatedLine } from '../opendata/DatasetCard';
import type { ProposedData } from '../opendata/tools';
import { Button, DataTable, Field, TextField } from '../ui';
import {
  DATA_LIMITATION_COPY,
  DATA_SHAPING_COPY,
  REVISE_DATA_COPY,
  USE_DATA_COPY,
  VIEW_OPENDATA_COPY,
} from './assistant-copy';

export interface DataPlanCardProps {
  proposed: ProposedData;
  outline: QueryOutline;
  onUse(): void;
  onRevise(text: string): void;
  busy: boolean;
}

export function DataPlanCard({ proposed, outline, onUse, onRevise, busy }: DataPlanCardProps) {
  const [revision, setRevision] = useState('');
  const { proposal, result, dataset } = proposed;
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
        {result.rowCount.toLocaleString('en-US')} {result.rowCount === 1 ? 'row' : 'rows'} ·{' '}
        {result.columns.length} {result.columns.length === 1 ? 'column' : 'columns'}
      </p>
      <DataTable
        aria-label="First 8 rows"
        columns={result.columns.map((label, index) => ({
          id: String(index),
          label,
          numeric:
            /^(?:U?TINYINT|U?SMALLINT|U?INTEGER|U?BIGINT|HUGEINT|FLOAT|DOUBLE|DECIMAL|NUMERIC|REAL)/i.test(
              result.types[index] ?? '',
            ),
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
        {dataset?.lastUpdated && <p>{updatedLine(dataset.lastUpdated)}</p>}
        <div>
          <Button
            variant="text"
            href={dataset?.pageUrl ?? `https://tryopendata.ai/datasets/${proposal.dataset}`}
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
      <div>
        <Button variant="primary" onPress={onUse} isDisabled={busy}>
          {USE_DATA_COPY}
        </Button>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!revision.trim() || busy) return;
          onRevise(revision.trim());
          setRevision('');
        }}
      >
        <Field label={REVISE_DATA_COPY} layout="stack">
          <TextField
            label={REVISE_DATA_COPY}
            value={revision}
            onChange={setRevision}
            isDisabled={busy}
          />
        </Field>
        <div>
          <Button type="submit" isDisabled={busy || !revision.trim()}>
            Send
          </Button>
        </div>
      </form>
    </section>
  );
}
