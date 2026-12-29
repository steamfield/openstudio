/** Shared evidence above the query disclosure in a review and on the Data step. */
import type { SourceFacts as Facts } from '@openstudio/core/opendata/source-facts';
import type { ReactNode } from 'react';
import { periodCopy, retrievedCopy } from './source-facts-copy';

interface Props {
  facts: Facts;
  /** Omitted when the review already names the same measure. */
  measure?: string;
  agency?: string;
  children: ReactNode;
}

/** Shows the period, retrieval time, credited source and measure without exposing the query. */
export function SourceFacts({ facts, measure, agency, children }: Props) {
  return (
    <dl className="grid gap-2 type-body text-ink-2 wrap-anywhere">
      <div>
        <dt className="type-caption text-muted">Period</dt>
        {periodCopy(facts).map((line) => (
          <dd key={line}>{line}</dd>
        ))}
      </div>
      <div>
        <dt className="type-caption text-muted">Retrieved</dt>
        <dd>{retrievedCopy(facts.retrievedAt)}</dd>
      </div>
      <div>
        <dt className="type-caption text-muted">Source{agency && `: ${agency}`}</dt>
        <dd className="grid gap-1">
          {!agency && !facts.datasets.includes(facts.title) && <p>{facts.title}</p>}
          {children}
        </dd>
      </div>
      {measure && (
        <div>
          <dt className="type-caption text-muted">Measure</dt>
          <dd>{measure}</dd>
        </div>
      )}
    </dl>
  );
}
