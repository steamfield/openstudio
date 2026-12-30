/** The empty conversation's paths from imported columns to a chart. */
import type { StudioProject } from '@openstudio/core/project';
import { tableOf } from '@openstudio/core/spec-kind';
import { useId, useMemo } from 'react';
import type { FixedCohort } from '../opendata/request';
import { Button } from '../ui';
import {
  NEXT_STEP_CHOOSE_SENTENCE,
  NEXT_STEP_EXAMPLES_LABEL,
  NEXT_STEP_HEADING,
  NEXT_STEP_SENTENCE,
} from './assistant-copy';
import { CohortChoice, useTrendChoices } from './CohortChoice';
import { nextStepExamples } from './next-step-examples';

/**
 * Offers local requests even when the only remaining option is to ask for more years.
 * @throws Error outside the editor.
 */
export function NextStep({
  suggesting,
  project,
  rows,
  onSuggest,
  blocked,
  running,
  onChoose,
  onRequest,
}: {
  suggesting: boolean;
  project: StudioProject;
  rows: boolean;
  onSuggest?: () => void;
  blocked?: string;
  running: boolean;
  onChoose(): void;
  onRequest(text: string, cohort?: FixedCohort, trend?: true): void;
}) {
  const blockedId = useId();
  const examples = useMemo(() => nextStepExamples(project, { rows }), [project, rows]);
  const choices = useTrendChoices();
  const choosing = suggesting || Boolean(tableOf(project.spec));

  return (
    <section
      aria-label="Next step"
      className="flex min-h-0 shrink flex-col gap-3 overflow-y-auto p-3"
    >
      <h3 className="type-body-strong text-ink">{NEXT_STEP_HEADING}</h3>
      {choosing && (
        <p className="type-body text-ink-2">
          {onSuggest ? NEXT_STEP_SENTENCE : NEXT_STEP_CHOOSE_SENTENCE}
        </p>
      )}
      {choosing && (
        <div className="flex flex-wrap gap-2">
          {onSuggest && (
            <Button
              isDisabled={running || Boolean(blocked)}
              aria-describedby={blocked ? blockedId : undefined}
              onPress={onSuggest}
            >
              Explore chart ideas
            </Button>
          )}
          <Button onPress={onChoose}>Choose a chart type</Button>
        </div>
      )}
      {choosing && onSuggest && blocked && (
        <p id={blockedId} className="type-caption text-muted">
          {blocked}
        </p>
      )}
      {choices && (
        <CohortChoice
          choices={choices}
          disabled={running}
          onChoose={(text, cohort) => onRequest(text, cohort, true)}
        />
      )}
      {!choosing && !choices && !examples.length && (
        <p className="type-body text-ink-2">Ask for a change, or ask about the data.</p>
      )}
      {examples.length > 0 && (
        <>
          <p className="type-caption text-muted">
            {choosing || choices ? NEXT_STEP_EXAMPLES_LABEL : 'Ask for something specific'}
          </p>
          <ul aria-label="Example requests" className="flex flex-col gap-2">
            {examples.map((example) => (
              <li key={example}>
                <Button
                  variant="ghost"
                  wrap
                  isDisabled={running}
                  onPress={() => onRequest(example)}
                >
                  {example}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
