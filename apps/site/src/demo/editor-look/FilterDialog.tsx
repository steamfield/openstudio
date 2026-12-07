/** Site-written copy of steps/data/FilterRows and FilterConditionRow. No modal focus changes during playback. */
import { type ReactNode, useState } from 'react';
import { InertControl } from '../react/WalkthroughIsland';

export type FilterDraft = { column: string; op: string; value: string };
export const COMPARISONS = [
  ['equals', 'is'],
  ['notEquals', 'is not'],
  ['gt', 'is greater than'],
  ['gte', 'is at least'],
  ['lt', 'is less than'],
  ['lte', 'is at most'],
  ['oneOf', 'is one of'],
  ['isEmpty', 'is empty'],
  ['isNotEmpty', 'is not empty'],
] as const;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-control grid-cols-[6rem_minmax(0,1fr)] items-center gap-2">
      <span className="text-caption text-ink-2">{label}</span>
      {children}
    </div>
  );
}

/** The editor uses a button and listbox, not a native select. Keep the exact ARIA names. */
function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative min-w-0">
      <button
        type="button"
        className="demo-input flex min-w-0 items-center justify-between gap-2 text-left"
        aria-label={`${options.find(([id]) => id === value)?.[1] ?? 'Choose a column'} ${label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="truncate">
          {options.find(([id]) => id === value)?.[1] ?? 'Choose a column'}
        </span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label={label}
          className="absolute top-full z-10 grid w-full border border-line-strong bg-canvas py-1 shadow-overlay"
        >
          {options.map(([id, text]) => (
            <button
              key={id}
              type="button"
              role="option"
              aria-selected={value === id}
              className="h-control px-2 text-left text-sm hover:bg-panel"
              onClick={() => {
                onChange(id);
                setOpen(false);
              }}
            >
              {text}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
export type FilterDialogProps = {
  draft: FilterDraft;
  columns: readonly string[];
  error: string | null;
  onChange: (draft: FilterDraft) => void;
  onApply: () => void;
  onClose: () => void;
};
export function FilterDialog({
  draft,
  columns,
  error,
  onChange,
  onApply,
  onClose,
}: FilterDialogProps) {
  const noValue = ['isEmpty', 'isNotEmpty'].includes(draft.op);
  const values = draft.op === 'oneOf';
  return (
    <div
      role="dialog"
      aria-label="Filter rows"
      className="border border-line-strong bg-canvas text-sm shadow-overlay"
    >
      <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-2">
        <h3 className="text-ink">
          <span className="font-display text-xl font-semibold">Filter rows</span>
        </h3>
        <button type="button" aria-label="Close Filter rows" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="grid gap-3 px-4 pb-4">
        <fieldset className="py-2">
          <legend className="text-caption font-medium">Condition 1</legend>
          <div className="mt-2 grid gap-2">
            <Field label="Column">
              <Choice
                label="Column"
                value={draft.column}
                options={columns.map((column) => [column, column])}
                onChange={(column) => onChange({ ...draft, column })}
              />
            </Field>
            <Field label="Comparison">
              <Choice
                label="Comparison"
                value={draft.op}
                options={COMPARISONS}
                onChange={(op) => onChange({ ...draft, op })}
              />
            </Field>
            {noValue ? null : (
              <Field label={values ? 'Values' : 'Value'}>
                {values ? (
                  <textarea
                    aria-label="Values"
                    className="demo-input h-auto"
                    value={draft.value}
                    onChange={(event) => onChange({ ...draft, value: event.target.value })}
                  />
                ) : (
                  <input
                    aria-label="Value"
                    className="demo-input"
                    value={draft.value}
                    onChange={(event) => onChange({ ...draft, value: event.target.value })}
                  />
                )}
              </Field>
            )}
            {values ? <p className="demo-hint">One value per line.</p> : null}
          </div>
        </fieldset>
        <InertControl>
          {(props) => (
            <button {...props} type="button" className="demo-option">
              Add condition
            </button>
          )}
        </InertControl>
        {error ? (
          <p role="alert" className="text-danger text-caption">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
        <button type="button" className="demo-option border-transparent" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="demo-option" onClick={onApply}>
          Apply filter
        </button>
      </div>
    </div>
  );
}
