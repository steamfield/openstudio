/** Progress sentences and the queries the author may inspect. */

import { SHOW_QUERY_COPY } from '../opendata/copy';
import { inlineQueryParams, sandboxUrl } from '../opendata/sandbox-link';
import { CodeBlock, Disclosure } from '../ui';
import type { FindDataStep } from './assistant-session';

export interface FindDataStepsProps {
  steps: FindDataStep[];
  running?: boolean;
}

export function FindDataSteps({ steps, running }: FindDataStepsProps) {
  return (
    <ol
      role="log"
      aria-label="Find data progress"
      className={`flex flex-col gap-2${steps.length || running ? ' p-3' : ''}`}
    >
      {steps.map((step, index) => (
        <li key={`${index}:${step.sentence}`} className="type-body text-ink">
          <p>{step.sentence}</p>
          {step.sql && (
            <Disclosure label={SHOW_QUERY_COPY}>
              <CodeBlock
                title="Query"
                code={inlineQueryParams(step.sql, step.params)}
                language="sql"
                action={{ label: 'Open in OpenData', href: sandboxUrl(step.sql, step.params) }}
              />
            </Disclosure>
          )}
        </li>
      ))}
      {running && (
        <li>
          <output className="type-caption flex items-center gap-2 text-muted">
            <span aria-hidden="true" className="flex gap-1">
              <span className="pulse-dot size-1 bg-current" />
              <span className="pulse-dot size-1 bg-current" />
              <span className="pulse-dot size-1 bg-current" />
            </span>
            Checking the data
          </output>
        </li>
      )}
    </ol>
  );
}
