/** Explains the table request and offers local, editable examples. */
import { Button as AriaButton } from 'react-aria-components';
import type { DatasetSummary } from '../opendata/client';
import { Button } from '../ui';
import { findDataPrivacyCopy, VIEW_OPENDATA_COPY } from './assistant-copy';
import { exampleRequests } from './example-requests';

export const DESCRIBE_DATA_COPY =
  'The assistant queries this dataset into one table for your chart. Say what to measure, for which places or groups, and over what period. You choose the chart after.';

export function DescribeData({
  summary,
  provider,
  disabled,
  onRequest,
}: {
  summary: DatasetSummary;
  provider: string;
  disabled: boolean;
  onRequest(text: string): void;
}) {
  const facts = [
    summary.agency || summary.provider,
    summary.period,
    summary.temporalGranularity,
    summary.geographicScope,
    summary.rows === undefined ? undefined : `${summary.rows.toLocaleString('en-US')} rows`,
  ]
    .filter(Boolean)
    .join(' · ');
  const examples = exampleRequests(summary);
  return (
    <section aria-label="Describe the data" className="flex min-w-0 flex-col gap-2 p-3">
      <h3 className="type-body-strong text-ink">Describe the data you need</h3>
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
          <div className="flex min-w-0 flex-wrap gap-1">
            {summary.columns.slice(0, 4).map((column) => (
              <span
                key={column.name}
                className="type-code max-w-full truncate border border-line px-1 text-muted"
                title={column.name}
              >
                {column.name}
              </span>
            ))}
            {summary.columns.length > 4 && (
              <span className="type-caption text-muted">+{summary.columns.length - 4} more</span>
            )}
          </div>
        )}
        <div>
          <Button variant="text" href={summary.pageUrl} target="_blank" rel="noopener noreferrer">
            {VIEW_OPENDATA_COPY}
          </Button>
        </div>
      </div>
      {examples.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="type-caption text-muted">Try one of these</p>
          {examples.map((example) => (
            <AriaButton
              key={example}
              isDisabled={disabled}
              onPress={() => onRequest(example)}
              className="type-body min-h-control w-full cursor-pointer rounded-xs py-1 text-left break-words text-ink-2 data-hovered:bg-panel data-focus-visible:focus-ring data-disabled:text-muted"
            >
              {example}
            </AriaButton>
          ))}
        </div>
      )}
      <p className="type-caption text-muted">{findDataPrivacyCopy(provider)}</p>
    </section>
  );
}
