/**
 * The Status column of a readable chart in the accounts library: Draft, Published or Unpublished
 * changes. A live row asks the server about changes only while it is on screen.
 */
import type { PublicationSummary } from '@openstudio/library/publishing';
import type { ChartMeta } from '@openstudio/library/types';
import { type ReactNode, useEffect } from 'react';
import { Skeleton } from '../../ui';
import { chartStatus } from '../query';
import { changeKey, publicationLabel } from './publication-state';
import type { Publications } from './usePublications';

const MARKS = {
  Draft: 'border border-ink-2',
  Published: 'bg-ink',
  'Unpublished changes': 'bg-warning',
} as const;

function LiveLabel({
  chart,
  summary,
  publications,
}: {
  chart: ChartMeta;
  summary: PublicationSummary;
  publications: Publications;
}) {
  const { check, checks } = publications;
  useEffect(() => check(chart, summary), [check, chart, summary]);
  const answer = checks.get(changeKey(chart.id, chart.revision, summary.version)) ?? 'checking';
  const label = publicationLabel(summary, answer);
  return (
    <Label label={label}>
      {answer === 'failed' && <span className="text-muted">, changes not checked</span>}
    </Label>
  );
}

function Label({ label, children }: { label: keyof typeof MARKS; children?: ReactNode }) {
  return (
    <span className="type-caption flex items-center gap-1.5 text-ink-2">
      <span aria-hidden="true" className={`size-1.5 shrink-0 ${MARKS[label]}`} />
      <span>
        {label}
        {children}
      </span>
    </span>
  );
}

/** Shows what readers see of `chart`, or that the library could not tell. */
export function PublicationStatus({
  chart,
  publications,
}: {
  chart: ChartMeta;
  publications: Publications;
}) {
  const { listing } = publications;
  if (listing.kind === 'loading')
    return (
      <div className="w-16 max-w-full">
        <Skeleton className="h-3 w-full" />
        <span className="sr-only">Checking publication status</span>
      </div>
    );
  if (listing.kind === 'failed')
    return <span className="type-caption text-muted">{chartStatus(chart, true)}</span>;
  const summary = listing.live.get(chart.id);
  if (!summary) return <Label label="Draft" />;
  return <LiveLabel chart={chart} summary={summary} publications={publications} />;
}
