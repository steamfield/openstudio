/** Read-only inspection of a chart's accepted OpenData source: datasets, retrieval, query and parameters. */
import { isSafeLink } from '@opendata-ai/openchart-core';
import type { DataOrigin as DataOriginSpec } from '@openstudio/core/project-format/types';
import type { ReactNode } from 'react';
import { SHOW_QUERY_COPY, VIEW_OPENDATA_COPY } from '../../assistant/assistant-copy';
import { sandboxUrl } from '../../opendata/sandbox-link';
import { Button, CodeBlock, Disclosure } from '../../ui';

/** Props for {@link DataOrigin}. */
export interface DataOriginProps {
  /** The accepted plan saved on the chart. */
  origin: DataOriginSpec;
}

/** A labelled fact row in the source panel. */
function OriginRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="type-caption text-muted">{label}</span>
      <div className="type-body break-words text-ink-2">{children}</div>
    </div>
  );
}

/**
 * The retrieval time as "Dec 2, 2026, 09:30 UTC", or the stored value when it does not parse.
 * UTC keeps the text the same on every host, so tests do not depend on the runner's time zone.
 */
function retrievedLabel(retrievedAt: string): string {
  const date = new Date(retrievedAt);
  if (Number.isNaN(date.getTime())) return retrievedAt;
  const when = date.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
    hour12: false,
  });
  return `${when} UTC`;
}

/**
 * Shows the OpenData query behind the chart's rows so a later editor can read the selection. The
 * link opens only when it is a safe http(s) address; otherwise its text shows the stored value.
 */
export function DataOrigin({ origin }: DataOriginProps) {
  const { datasets, retrievedAt, url, sql, params } = origin;
  const linkSafe = isSafeLink(url);
  return (
    <div className="grid gap-3">
      <OriginRow label={datasets.length === 1 ? 'Dataset' : 'Datasets'}>
        <ul>
          {datasets.map((dataset) => (
            <li key={dataset} className="font-mono">
              {dataset}
            </li>
          ))}
        </ul>
      </OriginRow>
      <OriginRow label="Retrieved">{retrievedLabel(retrievedAt)}</OriginRow>
      <OriginRow label="Source">
        {linkSafe ? (
          <Button variant="text" href={url} target="_blank" rel="noopener noreferrer">
            {VIEW_OPENDATA_COPY}
          </Button>
        ) : (
          <span className="break-all font-mono">{url}</span>
        )}
      </OriginRow>
      <Disclosure label={SHOW_QUERY_COPY}>
        <div className="flex flex-col gap-2">
          <CodeBlock
            title="Query"
            code={sql}
            language="sql"
            action={
              linkSafe ? { label: 'Open in OpenData', href: sandboxUrl(sql, params) } : undefined
            }
          />
          {params.length > 0 && (
            <CodeBlock title="Parameters" code={JSON.stringify(params)} language="json" />
          )}
        </div>
      </Disclosure>
    </div>
  );
}
