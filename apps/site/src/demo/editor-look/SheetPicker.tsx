/** The editor's shared/SheetPicker.tsx, kept inside the walkthrough frame. */
import { useId } from 'react';
import './editor-look.css';

export type SheetPickerProps = {
  sheets: readonly { name: string }[];
  chosen: string;
  onChange: (name: string) => void;
  onChoose: (name: string) => void;
  onCancel: () => void;
};

export function SheetPicker({ sheets, chosen, onChange, onChoose, onCancel }: SheetPickerProps) {
  const title = useId();
  return (
    <div
      role="dialog"
      aria-labelledby={title}
      className="border-line bg-canvas border"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-2">
        <h2
          id={title}
          style={{ font: '500 20px/26px var(--font-display)', letterSpacing: '-0.01em', margin: 0 }}
        >
          Which sheet?
        </h2>
        <button
          type="button"
          aria-label="Close Which sheet?"
          className="walkthrough-history-button"
          onClick={onCancel}
        >
          ×
        </button>
      </div>
      <div className="grid gap-3 px-4 pb-4 text-ink-2 text-sm leading-5">
        <p>This workbook has {sheets.length} sheets. Choose the one to import.</p>
        <div role="radiogroup" aria-label="Sheet" className="grid gap-1">
          {sheets.map(({ name }) => (
            <label
              key={name}
              className="flex min-h-control cursor-pointer items-center gap-2 text-[13px] leading-[18px]"
            >
              <input
                type="radio"
                name={title}
                value={name}
                checked={chosen === name}
                onChange={() => onChange(name)}
                className="accent-ink size-icon"
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="border-line flex justify-end gap-2 border-t px-4 py-3">
        <button
          type="button"
          className="demo-option text-xs! leading-4! font-normal!"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="border-accent bg-accent text-canvas h-control rounded-xs border px-3 text-xs leading-4 disabled:border-line disabled:bg-panel disabled:text-muted"
          disabled={!sheets.some(({ name }) => name === chosen)}
          onClick={() => {
            if (sheets.some(({ name }) => name === chosen)) onChoose(chosen);
          }}
        >
          Import sheet
        </button>
      </div>
    </div>
  );
}
