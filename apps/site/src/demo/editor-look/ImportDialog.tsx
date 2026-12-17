/** Site-written chrome for steps/data/ImportDialog.tsx and ReplacementColumns.tsx. */
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { InertControl } from '../react/WalkthroughIsland';
import './editor-look.css';

export type ImportDialogProps = {
  text: string;
  mode: 'new' | 'replace';
  fields: readonly string[];
  columns: readonly string[];
  mapping: Readonly<Record<string, string>>;
  onText: (text: string) => void;
  onMode: (mode: 'new' | 'replace') => void;
  onMapping: (field: string, column: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  error?: string | null;
};
const MODES = [
  { value: 'new', label: 'Start a new chart' },
  { value: 'replace', label: 'Replace data · keep this design' },
] as const;

/** React Aria's trigger names the selected text, then its field label. */
function Select({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: string; label: string }[];
  value: string | null;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const element = list.current;
    const body = element?.closest<HTMLElement>('[data-import-body]');
    if (element && body)
      body.scrollTop += Math.max(
        0,
        element.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom,
      );
  }, [open]);
  const selected =
    options.find((option) => option.value === value)?.label ?? 'Choose replacement column';
  return (
    <div className="grid gap-1">
      <button
        type="button"
        className="demo-input flex items-center justify-between text-left text-caption leading-[18px]"
        aria-label={`${selected} ${label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
      >
        {selected}
        <svg
          aria-hidden="true"
          className="size-icon shrink-0"
          viewBox="0 0 256 256"
          fill="currentColor"
        >
          <path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z" />
        </svg>
      </button>
      {open ? (
        <div
          ref={list}
          id={id}
          role="listbox"
          aria-label={label}
          className="border-line-control bg-canvas grid border py-1"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={value === option.value}
              className="hover:bg-panel h-control px-2 text-left text-sm"
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Embedded in the walkthrough's panel, so it leaves Play and the steps reachable. */
export function ImportDialog(props: ImportDialogProps) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Keep the next controls inside the embedded dialog, without scrolling the docs page.
    const container = body.current;
    if (!container) return;
    const section = container.querySelector(
      !props.text
        ? 'textarea'
        : props.mode === 'replace'
          ? 'fieldset'
          : '[aria-haspopup="listbox"]',
    );
    if (section)
      container.scrollTop +=
        section.getBoundingClientRect().bottom - container.getBoundingClientRect().bottom;
  }, [props.text, props.mode]);
  return (
    <section
      role="dialog"
      aria-label="Start with your data"
      className="border-line bg-canvas flex max-h-128 min-h-0 flex-col gap-3 border text-sm leading-5 text-ink-2"
    >
      <div className="flex shrink-0 items-start justify-between gap-2 px-4 pt-4">
        {/* Keep the editor heading level while avoiding the docs h2 and walkthrough h3 styles. */}
        <h4 aria-level={2} className="font-display text-xl leading-[26px] font-medium text-ink">
          Start with your data
        </h4>
        <button
          type="button"
          className="size-control shrink-0"
          aria-label="Close Start with your data"
          onClick={props.onClose}
        >
          <svg aria-hidden="true" className="size-icon" viewBox="0 0 256 256" fill="currentColor">
            <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
          </svg>
        </button>
      </div>
      <div ref={body} data-import-body="" className="grid min-h-0 gap-3 overflow-auto px-4 pb-4">
        <p>
          Paste CSV, TSV, an OpenData chart, an OpenChart spec or a Studio project. JSON opens a new
          chart. CSV and TSV can replace data in the current design. Your data stays in this
          browser.
        </p>
        <div className="border-line-strong grid justify-items-center gap-2 border border-dashed px-4 py-6">
          <p className="font-display text-xl leading-[26px] font-medium text-ink">
            Drop a file here
          </p>
          <p className="text-label leading-4 text-muted">
            CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows.
          </p>
          <InertControl>
            {(inert) => (
              <button type="button" className="demo-option text-caption leading-[18px]" {...inert}>
                Choose a local file
              </button>
            )}
          </InertControl>
        </div>
        <textarea
          aria-label="Or paste data"
          rows={12}
          className="border-line-control bg-canvas text-ink min-h-50.5 w-full resize-y rounded-xs border px-2 py-1 font-mono text-label leading-4"
          placeholder={'country,value\nJapan,84.7\nBrazil,75.8'}
          value={props.text}
          onChange={(event) => props.onText(event.target.value)}
        />
        <Select
          label="Import action"
          options={MODES}
          value={props.mode}
          onChange={(mode) => {
            if (mode === 'new' || mode === 'replace') props.onMode(mode);
          }}
        />
        {props.mode === 'replace' && props.columns.length ? (
          <fieldset className="grid gap-2 text-caption leading-[18px]">
            <legend className="text-label font-semibold text-ink">Match replacement columns</legend>
            <p>Match each existing field to an incoming column. The recipe runs on the new rows.</p>
            {props.fields.map((field) => (
              <Select
                key={field}
                label={field}
                options={props.columns.map((column) => ({ value: column, label: column }))}
                value={props.mapping[field] ?? (props.columns.includes(field) ? field : null)}
                onChange={(column) => props.onMapping(field, column)}
              />
            ))}
          </fieldset>
        ) : null}
        {props.error ? <p role="alert">{props.error}</p> : null}
      </div>
      <div className="border-line flex shrink-0 justify-end border-t px-4 py-3">
        <button
          type="button"
          className="demo-option text-caption leading-[18px]"
          disabled={!props.text.trim()}
          onClick={props.onSubmit}
        >
          {props.mode === 'replace' ? 'Replace data' : 'Preview your data'}
        </button>
      </div>
    </section>
  );
}
