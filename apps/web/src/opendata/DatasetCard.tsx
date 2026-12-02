/** One OpenData search result: what the dataset is, where it's from, and the action that uses it. */

import { MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import { Button } from '../ui';
import type { DatasetSummary } from './client';
import { TOO_LARGE_COPY } from './copy';

/** Props for {@link DatasetCard}. */
export interface DatasetCardProps {
  dataset: DatasetSummary;
  disabled: boolean;
  /** Whether this card's chart is being created. */
  pending: boolean;
  onBuild(): void;
}

/** Who published the dataset: the agency's name, else the provider's short name. */
function sourceLine(dataset: DatasetSummary): string {
  return dataset.agency ?? dataset.provider.toUpperCase();
}

/** "203,795 rows · too large to chart directly", or undefined when the size is unknown. */
function rowsLine(rows: number | undefined): string | undefined {
  if (rows === undefined) return undefined;
  const count = `${rows.toLocaleString('en-US')} rows`;
  return rows > MAX_IMPORT_ROWS ? `${count} · ${TOO_LARGE_COPY}` : count;
}

/** "Updated Oct 1, 2025" from an ISO date, or the text as OpenData gave it when it isn't one. */
export function updatedLine(lastUpdated: string): string {
  const date = new Date(lastUpdated);
  // A date-only ISO string is midnight UTC; formatting in UTC keeps it on the same day everywhere.
  const shown = Number.isNaN(date.getTime())
    ? lastUpdated
    : date.toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  return `Updated ${shown}`;
}

/** The size, period and freshness facts that are known, in that order. */
function factsOf(dataset: DatasetSummary): string[] {
  const facts = [
    rowsLine(dataset.rows),
    dataset.period,
    dataset.lastUpdated && updatedLine(dataset.lastUpdated),
  ];
  return facts.filter((fact): fact is string => Boolean(fact));
}

/** Renders one search result card as a list item. */
export function DatasetCard({ dataset, disabled, pending, onBuild }: DatasetCardProps) {
  const description = dataset.descriptionLayman ?? dataset.description;
  const [limitation] = dataset.limitations;
  const facts = factsOf(dataset);
  return (
    <li className="grid justify-items-start gap-2 border-b border-line py-3">
      <div className="grid gap-1">
        <h3 className="type-body-strong text-ink">{dataset.name}</h3>
        <p className="type-caption text-muted">{sourceLine(dataset)}</p>
        {facts.length > 0 && <p className="type-caption text-muted">{facts.join(' · ')}</p>}
      </div>
      {description && <p className="type-body line-clamp-2 text-ink-2">{description}</p>}
      {limitation && <p className="type-caption text-muted">Limitation: {limitation}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Button isDisabled={disabled} onPress={onBuild}>
          {pending ? 'Creating chart' : 'Build a chart with the assistant'}
        </Button>
        <Button variant="text" href={dataset.pageUrl} target="_blank" rel="noopener noreferrer">
          View on OpenData
        </Button>
      </div>
    </li>
  );
}
