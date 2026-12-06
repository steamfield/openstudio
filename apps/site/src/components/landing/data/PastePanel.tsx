/**
 * The data demo's Paste tab: the paste box with its sample button, the column
 * types core read from it, the chart types core suggests with a reason each,
 * the paper the chart draws on (`chart`, the island's live host), and the
 * picked chart's text fields, in that order: the order a phone reads them in,
 * so the chart follows the pick. From 1024px the paper takes its own column
 * beside the rest (data.css). It reserves measured room for stacked playback
 * and keeps a readable result still until reader input. A stopped run with no
 * readable paste releases that room. The island reads the paste and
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
  /** The chart block the player watches while docked. */
  stageRef: RefObject<HTMLDivElement | null>;
  /** The bar rendered last in the chart block. */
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
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const height = useReservedHeight(listRef, panelRef, reserving);
  const columnsRef = useRef<HTMLParagraphElement>(null);
  const columnsHeight = useReservedHeight(columnsRef, panelRef, reserving);
  const revealed = useRevealAgain((read?.suggestions ?? []).map((entry) => entry.type).join(' '));
  return (
    <div
      ref={panelRef}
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
      <div className="data-picks">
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
            <li
              key={placeholder ? `placeholder-${type}` : type}
              className="data-suggestion"
              data-motion-part
            >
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
      </div>
      <div ref={props.stageRef} className="data-output">
        {props.chart}
        {props.playbar}
      </div>
      {props.fields === null && !reserving ? null : (
        <div className="data-fields" data-placeholder={props.fields === null ? '' : undefined}>
          {props.fields &&
            TEXT_FIELDS.map(({ key, label }) => (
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

/** Returns the natural height of ref while reserve is true, remeasured when the panel's width changes. */
function useReservedHeight(
  ref: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLDivElement | null>,
  reserve: boolean,
): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const block = ref.current;
    const panel = panelRef.current;
    if (!reserve || !block || !panel) return;
    const measure = () => {
      const minimum = block.style.minHeight;
      block.style.minHeight = '';
      const naturalHeight = block.getBoundingClientRect().height;
      block.style.minHeight = minimum;
      setHeight(naturalHeight);
    };
    let width = panel.getBoundingClientRect().width;
    measure();
    const observer = new ResizeObserver(() => {
      const nextWidth = panel.getBoundingClientRect().width;
      if (nextWidth === width) return;
      width = nextWidth;
      measure();
    });
    observer.observe(panel);
    return () => {
      observer.disconnect();
      setHeight(0);
    };
  }, [ref, panelRef, reserve]);
  return height;
}
