/** The public-data plan an author reviews before importing. */
import type { QueryOutline } from '@openstudio/core/opendata/query-outline';
import { useState } from 'react';
import type { ProposedData } from '../opendata/tools';
import { Button, Field, TextField } from '../ui';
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
  const updated = dataset?.lastUpdated && new Date(dataset.lastUpdated);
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
        {result.rowCount.toLocaleString('en-US')} rows · {result.columns.length} columns
      </p>
      <div className="overflow-auto">
        <table className="w-full border-collapse text-left type-body">
          <thead>
            <tr className="border-b border-line-strong">
              {result.columns.map((column, index) => (
                <th scope="col" className="type-body-strong px-2 py-1" key={`${index}:${column}`}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.slice(0, 8).map((row, index) => (
              <tr className="border-b border-line" key={index}>
                {result.columns.map((column, col) => (
                  <td
                    className={
                      typeof row[col] === 'number' ? 'type-data px-2 py-1 text-right' : 'px-2 py-1'
                    }
                    key={`${col}:${column}`}
                  >
                    {row[col] == null
                      ? ''
                      : typeof row[col] === 'object'
                        ? JSON.stringify(row[col])
                        : String(row[col])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dataset && (
        <div className="flex flex-col gap-1 border-t border-line pt-3 type-caption text-muted">
          <p>{dataset.agency ?? dataset.provider.toUpperCase()}</p>
          <p>{dataset.name}</p>
          {dataset.period && <p>{dataset.period}</p>}
          {dataset.lastUpdated && (
            <p>
              Updated{' '}
              {updated && !Number.isNaN(updated.getTime())
                ? updated.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
                : dataset.lastUpdated}
            </p>
          )}
          <div>
            <Button variant="text" href={dataset.pageUrl} target="_blank" rel="noopener noreferrer">
              {VIEW_OPENDATA_COPY}
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1 border-t border-line pt-3">
        <h4 className="type-body-strong">{DATA_SHAPING_COPY}</h4>
        <ul className="type-body text-ink-2">
          {shaped.map((item, index) => (
            <li key={`${index}:${item}`}>{item}</li>
          ))}
        </ul>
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
