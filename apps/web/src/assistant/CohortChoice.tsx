/** Offers an editable request for more years of an accepted public snapshot. */
import { useMemo, useState } from 'react';
import { useEditor } from '../editor/EditorProvider';
import type { FixedCohort } from '../opendata/request';
import { Button, Disclosure, RadioGroup } from '../ui';
import { groupNoun, type TrendChoice, trendChoices } from './cohort';

/** Reads the member's accepted snapshot for both the initial choice and a repeat request.
 * @throws Error outside the editor.
 */
export function useTrendChoices() {
  const { state } = useEditor();
  const project = state.history.present;
  const accepted = state.assistant?.acceptedPublicSource;
  return useMemo(() => trendChoices(project, accepted), [project, accepted]);
}

/** The scopes available for the current snapshot and the composer action. */
export interface CohortChoiceProps {
  choices: TrendChoice[];
  disabled: boolean;
  /** Fills the composer. Nothing is sent. */
  onChoose(question: string, cohort?: FixedCohort): void;
}

/** Keeps the fixed names selected until the author chooses a different population. */
export function CohortChoice({ choices, disabled, onChoose }: CohortChoiceProps) {
  const [selection, setSelection] = useState<string>();
  const choice = choices.find((item) => item.label === selection) ?? choices[0];
  const field = choices[0]?.cohort?.field;
  const states = field && groupNoun(field) === 'states';
  return (
    <Disclosure label="See this over time · needs more years">
      <div className="type-body flex flex-col items-start gap-2 wrap-anywhere">
        {choice ? (
          <>
            <RadioGroup
              label={states ? 'States to include' : 'Groups to include'}
              options={choices.map(({ label }) => ({ value: label, label }))}
              value={choice.label}
              onChange={setSelection}
              isDisabled={disabled}
            />
            {choice.cohort && <p>{choice.cohort.names.join(', ')}</p>}
            <Button isDisabled={disabled} onPress={() => onChoose(choice.question, choice.cohort)}>
              Fill request
            </Button>
          </>
        ) : (
          <p>Describe the groups and years you want in your request.</p>
        )}
      </div>
    </Disclosure>
  );
}
