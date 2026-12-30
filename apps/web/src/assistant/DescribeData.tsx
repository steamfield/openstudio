/** Explains the table request and offers local, editable examples. */
import type { DatasetSummary } from '../opendata/client';
import { VIEW_OPENDATA_COPY } from '../opendata/copy';
import { Button } from '../ui';
import {
  DESCRIBE_DATA_COPY,
  FIND_DATA_EXAMPLES_COPY,
  FIND_DATA_REQUEST_COPY,
} from './assistant-copy';
import { exampleRequests } from './example-requests';

export function DescribeData({
  summary,
  privacy,
  disabled,
  onRequest,
}: {
  summary: DatasetSummary;
  /** Where Send takes the question, in one sentence. */
  privacy: string;
  disabled: boolean;
  onRequest(text: string): void;
}) {
  const facts = [
    summary.agency || summary.provider.toUpperCase(),
    summary.period,
    summary.temporalGranularity,
    summary.geographicScope,
    summary.rows === undefined ? undefined : `${summary.rows.toLocaleString('en-US')} rows`,
  ]
    .filter(Boolean)
    .join(' · ');
  const examples = exampleRequests(summary);
  return (
    <section aria-label={FIND_DATA_REQUEST_COPY} className="flex min-w-0 flex-col gap-2 p-3">
      <h3 className="type-body-strong text-ink">{FIND_DATA_REQUEST_COPY}</h3>
      <p className="type-body text-ink-2">{DESCRIBE_DATA_COPY}</p>
      <div className="flex min-w-0 flex-col gap-2 border-y border-line py-2">
        <p className="type-body-strong truncate text-ink" title={summary.name}>
          {summary.name}
        </p>
        {facts && (
          <p className="type-caption truncate text-muted" title={facts}>
            {facts}
          </p>
        )}
        {summary.columns.length > 0 && (
          <ul aria-label="Dataset columns" className="flex min-w-0 flex-wrap gap-1">
            {summary.columns.slice(0, 4).map((column) => (
              <li
                key={column.name}
                className="type-code max-w-full truncate border border-line px-1 text-muted"
                title={column.name}
              >
                {column.name}
              </li>
            ))}
            {summary.columns.length > 4 && (
              <li className="type-caption text-muted">+{summary.columns.length - 4} more</li>
            )}
          </ul>
        )}
        <div>
          <Button variant="text" href={summary.pageUrl} target="_blank" rel="noopener noreferrer">
            {VIEW_OPENDATA_COPY}
          </Button>
        </div>
      </div>
      {examples.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="type-caption text-muted">{FIND_DATA_EXAMPLES_COPY}</p>
          <ul aria-label="Example requests" className="flex flex-col gap-2">
            {examples.map((example) => (
              <li key={example}>
                <Button
                  variant="ghost"
                  wrap
                  isDisabled={disabled}
                  onPress={() => onRequest(example)}
                >
                  {example}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="type-caption text-muted">{privacy}</p>
    </section>
  );
}
