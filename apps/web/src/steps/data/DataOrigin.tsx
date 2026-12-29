/** Read-only inspection of a chart's accepted OpenData source: datasets, retrieval, query and parameters. */
import { isSafeLink } from '@opendata-ai/openchart-core';
import {
  type AcceptedPublicSource,
  matchesAcceptedSource,
} from '@openstudio/core/opendata/accepted-source';
import { sourceFacts } from '@openstudio/core/opendata/source-facts';
import type { StudioProject } from '@openstudio/core/project';
import { useMemo } from 'react';
import { SHOW_QUERY_COPY, VIEW_OPENDATA_COPY } from '../../opendata/copy';
import { SourceFacts } from '../../opendata/SourceFacts';
import { sandboxUrl } from '../../opendata/sandbox-link';
import { measureCopy } from '../../opendata/source-facts-copy';
import { Button, CodeBlock, Disclosure } from '../../ui';

/** Props for {@link DataOrigin}. */
export interface DataOriginProps {
  project: StudioProject;
  accepted?: AcceptedPublicSource;
}

/** Checks this member's acceptance against the visible project's original source rows. */
export function DataOrigin({ project, accepted }: DataOriginProps) {
  const facts = useMemo(
    () => sourceFacts(project, { accepted: matchesAcceptedSource(project, accepted) }),
    [project, accepted],
  );
  if (!project.dataOrigin || !facts) return null;
  const { url, sql, params } = project.dataOrigin;
  const linkSafe = isSafeLink(url);
  return (
    <div className="grid gap-3">
      <SourceFacts facts={facts} measure={measureCopy(project)}>
        <p className="type-caption text-muted">
          {facts.datasets.length === 1 ? 'Dataset' : 'Datasets'}
        </p>
        <ul>
          {facts.datasets.map((dataset) => (
            <li key={dataset} className="font-mono">
              {dataset}
            </li>
          ))}
        </ul>
        {linkSafe ? (
          <div>
            <Button variant="text" href={url} target="_blank" rel="noopener noreferrer">
              {VIEW_OPENDATA_COPY}
            </Button>
          </div>
        ) : (
          <span className="break-all font-mono">{url}</span>
        )}
      </SourceFacts>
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
