/** Progress sentences and the queries the author may inspect. */
import { Disclosure } from '../ui';
import { SHOW_QUERY_COPY } from './assistant-copy';
import type { FindDataStep } from './assistant-session';

export interface FindDataStepsProps {
  steps: FindDataStep[];
}

export function FindDataSteps({ steps }: FindDataStepsProps) {
  return (
    <ol className="flex flex-col gap-2 p-3">
      {steps.map((step, index) => (
        <li key={`${index}:${step.sentence}`} className="type-body text-ink">
          <p>{step.sentence}</p>
          {step.sql && (
            <Disclosure label={SHOW_QUERY_COPY}>
              <pre className="overflow-auto border border-line p-2">
                <code>{step.sql}</code>
              </pre>
            </Disclosure>
          )}
        </li>
      ))}
    </ol>
  );
}
