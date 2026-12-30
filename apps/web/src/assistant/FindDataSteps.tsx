/** Progress sentences and the queries the author may inspect. */

import { SHOW_QUERY_COPY } from '../opendata/copy';
import { inlineQueryParams, sandboxUrl } from '../opendata/sandbox-link';
import { CodeBlock, Disclosure } from '../ui';
import type { FindDataStep } from './assistant-session';
import { ReplyActivity } from './ReplyActivity';
import type { Activity } from './reply-activity';

export interface FindDataStepsProps {
  steps: FindDataStep[];
  proposal?: Pick<FindDataStep, 'sql' | 'params'>;
  running?: boolean;
  activity?: Activity;
}

function queryKey({ sql, params }: Pick<FindDataStep, 'sql' | 'params'>) {
  return JSON.stringify([sql, params ?? []]);
}

/** Keeps the final query with its plan and shows each earlier query once. */
export function FindDataSteps({ steps, running, activity, proposal }: FindDataStepsProps) {
  const seen = new Set(proposal ? [queryKey(proposal)] : []);
  const visible = steps.filter((step) => {
    if (!step.sql) return true;
    const key = queryKey(step);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return (
    <ol
      role="log"
      aria-label="Find data progress"
      className={`flex flex-col gap-2${visible.length || running ? ' p-3' : ''}`}
    >
      {visible.map((step, index) => (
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
          <ReplyActivity label={activity?.tool ?? 'Checking the data'} activity={activity} />
        </li>
      )}
    </ol>
  );
}
