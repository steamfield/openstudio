/**
 * The Annotate fields beside the revenue chart, in the editor's labels: the
 * Highlight choice of one company, and the note's Text once a note is on the
 * chart. The island owns every value.
 */
import { annotateCopy } from '../../../landing/annotate';
import { DraftField } from '../../shared/DraftField';
import type { Note } from './annotate-states';

export type AnnotateFieldsProps = {
  series: readonly string[];
  highlighted: readonly string[];
  note: Note | null;
  draft: string | null;
  refusal: string | null;
  disabled: boolean;
  onHighlight: (series: string) => void;
  onDraft: (text: string) => void;
  onCommit: (text: string) => void;
};

/** The Highlight options, then the note's Text or a line saying how to add one. */
export function AnnotateFields({
  series,
  highlighted,
  note,
  draft,
  refusal,
  disabled,
  onHighlight,
  onDraft,
  onCommit,
}: AnnotateFieldsProps) {
  return (
    <div className="demo-fields">
      <fieldset className="demo-field demo-fieldset">
        <legend className="demo-label">{annotateCopy.highlightLabel}</legend>
        <div className="demo-options">
          {series.map((name) => (
            <button
              key={name}
              type="button"
              className="demo-option"
              aria-pressed={highlighted.includes(name)}
              disabled={disabled}
              onClick={() => onHighlight(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </fieldset>
      <h3 className="demo-part">{annotateCopy.notesHeading}</h3>
      {note ? (
        <DraftField
          field="note"
          label={annotateCopy.textField}
          value={note.text}
          draft={draft}
          disabled={disabled}
          error={refusal}
          onDraft={onDraft}
          onCommit={onCommit}
        />
      ) : (
        <p className="demo-hint">{annotateCopy.noNote}</p>
      )}
    </div>
  );
}
