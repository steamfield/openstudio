/**
 * The data demo's Paste tab: the paste box with its sample button, the column
 * types core read from it, the chart types core suggests with a reason each,
 * the picked chart's Title field, and the paper the chart draws on (`chart`,
 * the island's live host). It owns no state; the island reads the paste and
 * runs the pick and the title.
 */
import { type ReactNode, useId } from 'react';
import { columnTypesSentence, dataCopy, suggestionReason } from '../../../landing/data';
import type { GalleryTypeId } from '../../../lib/studio-data';
import type { PasteReading } from './data-state';
import { useRevealAgain } from './use-reveal-again';

export type PastePanelProps = {
  id: string;
  labelledBy: string;
  hidden: boolean;
  /** True until the island hydrates, so the server render's controls take no input. */
  inert: boolean;
  text: string;
  reading: PasteReading;
  picked: GalleryTypeId | null;
  /** The pick's refusal, in the operation's own words. */
  refusal: string | null;
  /** The Title field's text once a chart is drawn; null hides the field. */
  title: string | null;
  /** The chart's paper: the live host and, until it draws, the build-time still. */
  chart: ReactNode;
  onText: (text: string) => void;
  onSample: () => void;
  onPick: (type: GalleryTypeId) => void;
  onDraft: (text: string) => void;
  onCommitTitle: () => void;
};

/** The Paste tab's panel. */
export function PastePanel(props: PastePanelProps) {
  const { reading, picked, text } = props;
  const ids = useId();
  const read = reading.kind === 'read' ? reading : null;
  const suggestions = read?.suggestions ?? [];
  const revealed = useRevealAgain(suggestions.map((entry) => entry.type).join(' '));
  return (
    <div
      id={props.id}
      role="tabpanel"
      aria-labelledby={props.labelledBy}
      hidden={props.hidden}
      inert={props.inert}
      className="data-paste"
    >
      <div className="data-input">
        <label className="data-label" htmlFor={`${ids}-box`}>
          {dataCopy.pasteLabel}
        </label>
        <textarea
          id={`${ids}-box`}
          className="data-box"
          rows={8}
          spellCheck={false}
          placeholder={dataCopy.pastePlaceholder}
          value={text}
          onChange={(event) => props.onText(event.target.value)}
        />
        <p className="data-sample">
          <button type="button" className="data-button" onClick={props.onSample}>
            {dataCopy.useSample}
          </button>
          <span className="data-note">{dataCopy.sampleNote}</span>
        </p>
        <h3 className="data-label">{dataCopy.columnsHeading}</h3>
        <p className="data-columns" aria-live="polite">
          {columnsLine(reading)}
        </p>
      </div>
      <div className="data-output">
        <h3 className="data-label">{dataCopy.suggestionsHeading}</h3>
        {read && suggestions.length === 0 ? (
          <p className="data-note">{dataCopy.suggestionsEmpty}</p>
        ) : null}
        <ul
          className="data-suggestions"
          aria-label={dataCopy.suggestionsHeading}
          data-reveal
          data-revealed={revealed ? '' : undefined}
        >
          {suggestions.map(({ type, name }) => (
            <li key={type} className="data-suggestion" data-motion-part>
              <button
                type="button"
                className="data-pick"
                aria-pressed={type === picked}
                aria-describedby={`${ids}-${type}`}
                onClick={() => props.onPick(type)}
              >
                {name}
              </button>
              <p id={`${ids}-${type}`} className="data-reason">
                {suggestionReason(type, read?.columns ?? [])}
              </p>
            </li>
          ))}
        </ul>
        <output className="data-refusal">{props.refusal}</output>
        {props.title === null ? null : (
          <label className="data-title">
            <span className="data-label">{dataCopy.titleLabel}</span>
            <input
              type="text"
              className="data-field"
              value={props.title}
              onChange={(event) => props.onDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') props.onCommitTitle();
              }}
              onBlur={props.onCommitTitle}
            />
          </label>
        )}
        {props.chart}
      </div>
    </div>
  );
}

/** What the Columns line says: each column's type, why the paste can't be read, or what to do first. */
function columnsLine(reading: PasteReading): string {
  switch (reading.kind) {
    case 'read':
      return columnTypesSentence(reading.columns);
    case 'refused':
      return reading.message;
    case 'empty':
      return dataCopy.columnsEmpty;
  }
}
