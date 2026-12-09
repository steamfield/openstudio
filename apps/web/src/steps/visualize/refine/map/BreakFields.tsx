/**
 * The "Breaks at" fields of a custom scale, one number field per break, each committing on Enter
 * or when it loses focus. Breaks the operation refused stay as typed, the edited field marked
 * invalid, with core's sentence and the breaks the map keeps until they are fixed.
 */
import type { JSX } from 'react';
import { Field, Notice, NumberField } from '../../../../ui';
import { andList } from './scale-wording';
import type { BreakDraft } from './use-color-edits';

/** Props for {@link BreakFields}. */
export interface BreakFieldsProps {
  /** The breaks the map draws now. */
  applied: readonly number[];
  /** Breaks the operation refused, shown in place of the applied ones until fixed. */
  draft: BreakDraft | undefined;
  /** Commits the breaks with one changed, naming the field that changed. */
  onCommit(breaks: number[], editedIndex: number): void;
}

/** The custom break fields and the notice for breaks that were not applied. */
export function BreakFields({ applied, draft, onCommit }: BreakFieldsProps): JSX.Element {
  const shown = draft?.breaks ?? applied;
  // The fields are positional: the first field is always the lowest break's.
  const positions = shown.map((value, position) => ({ value, position }));
  const commit = (index: number, value: number | null) => {
    if (value === null || value === shown[index]) return;
    onCommit(
      shown.map((current, at) => (at === index ? value : current)),
      index,
    );
  };
  return (
    <>
      <Field label="Breaks at">
        <fieldset aria-label="Breaks at" className="flex min-w-0 flex-1 gap-1">
          {positions.map(({ value, position }) => (
            <NumberField
              key={position}
              label={`Break ${position + 1}`}
              value={value}
              isRequired
              isInvalid={draft?.editedIndex === position}
              onChange={(next) => commit(position, next)}
            />
          ))}
        </fieldset>
      </Field>
      {draft && (
        <Notice tone="warning" title="Breaks not applied">
          <span>{draft.message}</span>{' '}
          <span>{`The map keeps ${andList(applied)} until then.`}</span>
        </Notice>
      )}
    </>
  );
}
