/**
 * The data demo's Paste tab: the paste box with its sample button, the column
 * types core read from it, the chart types core suggests with a reason each,
 * the paper the chart draws on (`chart`, the island's live host), and the
 * picked chart's text fields, in that order: the order a phone reads them in,
 * so the chart follows the pick. From 1024px the paper takes its own column
 * beside the rest (data.css). It measures the sample list while the script owns
 * a stacked layout, keeping
 * room for its suggestions before they appear. The island reads the paste and
 * runs the pick and the text operations.
 */
import { type ReactNode, type RefObject, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  columnTypesSentence,
  DATA_SAMPLE_CSV,
  dataCopy,
  suggestionReason,
} from '../../../landing/data';
import type { GalleryTypeId } from '../../../lib/studio-data';
import {
  type ChartText,
  type PasteReading,
  readPaste,
  TEXT_FIELDS,
  type TextKey,
} from './data-state';
import { useRevealAgain } from './use-reveal-again';

const SAMPLE = readPaste(DATA_SAMPLE_CSV);

/** The paste panel's reading, chart stage and reader actions. */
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
  /** The chart's text once drawn; null hides the fields. */
  fields: ChartText | null;
  /** The chart's paper: the live host and, until it draws, the build-time still. */
  chart: ReactNode;
  stageRef: RefObject<HTMLElement | null>;
  playbar: ReactNode;
  /** Holds the script's measured space until reader input releases it. */
  reserveSuggestions: boolean;
  onText: (text: string) => void;
  onSample: () => void;
  onPick: (type: GalleryTypeId) => void;
  onField: (key: TextKey, text: string) => void;
};

/** The Paste tab's panel. */
export function PastePanel(props: PastePanelProps) {
  const { reading, picked, text } = props;
  const ids = useId();
  const read = reading.kind === 'read' ? reading : null;
  const reserving = props.reserveSuggestions;
  const placeholder = reserving && !read;
  const shown = placeholder && SAMPLE.kind === 'read' ? SAMPLE : read;
  const suggestions = shown?.suggestions ?? [];
  const listRef = useRef<HTMLUListElement>(null);
  const height = useReservedHeight(listRef, reserving);
  const columnsRef = useRef<HTMLParagraphElement>(null);
  const columnsHeight = useReservedHeight(columnsRef, reserving);
  const revealed = useRevealAgain((read?.suggestions ?? []).map((entry) => entry.type).join(' '));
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
        <p
          ref={columnsRef}
          className="data-columns"
          aria-live="polite"
          style={reserving ? { minHeight: columnsHeight } : undefined}
        >
          {columnsLine(reading)}
        </p>
      </div>
      <section className="data-picks" aria-label="Chart suggestions">
        <h3 className="data-label">{dataCopy.suggestionsHeading}</h3>
        {read && suggestions.length === 0 ? (
          <p className="data-note">{dataCopy.suggestionsEmpty}</p>
        ) : null}
        <ul
          ref={listRef}
          className="data-suggestions"
          aria-hidden={placeholder || undefined}
          inert={placeholder}
          data-placeholder={placeholder ? '' : undefined}
          style={reserving ? { minHeight: height } : undefined}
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
                {suggestionReason(type, shown?.columns ?? [])}
              </p>
            </li>
          ))}
        </ul>
        <output className="data-refusal">{props.refusal}</output>
      </section>
      <section ref={props.stageRef} className="data-output" aria-label="Chart preview">
        {props.chart}
        {props.playbar}
      </section>
      {props.fields === null ? null : (
        <div className="data-fields">
          {TEXT_FIELDS.map(({ key, label }) => (
            <label key={key} className="data-title">
              <span className="data-label">{label}</span>
              <input
                type="text"
                name={key}
                className="data-field"
                value={props.fields?.[key] ?? ''}
                onChange={(event) => props.onField(key, event.target.value)}
              />
            </label>
          ))}
        </div>
      )}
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

/** Holds a rendered block's room while the script owns the stacked panel, including the empty columns line. */
function useReservedHeight(ref: RefObject<HTMLElement | null>, reserve: boolean): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const block = ref.current;
    if (!reserve || !block) return;
    const measure = () => setHeight(block.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(block);
    return () => observer.disconnect();
  }, [ref, reserve]);
  return height;
}
