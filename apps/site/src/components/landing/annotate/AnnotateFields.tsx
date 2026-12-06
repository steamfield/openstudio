/**
 * The Annotate fields beside the revenue chart, in the editor's labels: the
 * Highlight choice of one company, and the note's Text once a note is on the
 * chart. The island owns every value.
 */
import { CheckRow, DraftField } from '../../../demo';
import './annotate-fields.css';
import { annotateCopy } from '../../../landing/annotate';
import type { Note } from './annotate-states';

/** The note inspector’s values and reader actions. */
export type AnnotateFieldsProps = {
  series: readonly string[];
  highlighted: readonly string[];
  note: Note | null;
  draft: string | null;
  refusal: string | null;
  disabled: boolean;
  /** A stacked inspector keeps the note field visible before a point is chosen. */
  stacked: boolean;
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
  stacked,
  onHighlight,
  onDraft,
  onCommit,
}: AnnotateFieldsProps) {
  return (
    <div className="demo-fields">
      <fieldset className="demo-field demo-fieldset">
        <legend className="demo-label">{annotateCopy.highlightLabel}</legend>
        <div className="demo-options annotate-options">
          {series.map((name) => (
            <div className="annotate-option" key={name}>
              <span className="annotate-option-size" data-series={name} aria-hidden="true" />
              <CheckRow
                series={name}
                checked={highlighted.includes(name)}
                inert={disabled}
                onChange={() => onHighlight(name)}
              />
            </div>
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
      ) : stacked ? (
        <label className="demo-field">
          <span className="demo-label">{annotateCopy.textField}</span>
          <input
            className="demo-input"
            value=""
            placeholder={annotateCopy.noNote}
            aria-description={annotateCopy.noNote}
            disabled
            readOnly
          />
        </label>
      ) : (
        <p className="demo-hint">{annotateCopy.noNote}</p>
      )}
    </div>
  );
}
