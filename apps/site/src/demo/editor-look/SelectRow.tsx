/** Site-written chrome for apps/web/src/ui/Select.tsx: a trigger and a listbox. */
import { useId, useState } from 'react';
import './editor-look.css';

export type SelectRowOption<T extends string> = {
  value: T;
  label: string;
  /** A muted note at the option's right, such as "1200 by 630 px". */
  meta?: string;
  /** Retains an unsupported choice with its data requirement. */
  isDisabled?: boolean;
  /** Reads the note separately from the option’s name, as React Aria does. */
  description?: string;
};

export type SelectRowProps<T extends string> = {
  /** The field's label, shown above the trigger and ending its accessible name. */
  label: string;
  /** Visible row label when the editor gives the control a more specific accessible name. */
  displayLabel?: string;
  options: readonly SelectRowOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** Trigger text while nothing is chosen. */
  placeholder?: string;
  /** Shows the control but leaves it to the walkthrough: no list opens. */
  inert?: boolean;
  truncate?: boolean;
};

/**
 * React Aria names the editor's trigger "<chosen text> <label>", so walkthrough targets
 * written `select "Label"` match `/(^|\s)Label$/` here as they do in the editor.
 */
export function SelectRow<T extends string>({
  label,
  displayLabel,
  options,
  value,
  onChange,
  placeholder = 'Choose',
  inert,
  truncate = false,
}: SelectRowProps<T>) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const chosen = options.find((option) => option.value === value)?.label;
  const shown = chosen ?? placeholder;
  return (
    <div className="grid gap-1">
      <span className="text-caption text-ink-2" aria-hidden="true">
        {displayLabel ?? label}
      </span>
      <button
        type="button"
        className="demo-input flex items-center justify-between text-left text-caption leading-[18px]"
        aria-label={`${shown} ${label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-disabled={inert || undefined}
        title={inert ? 'Try this in the editor.' : undefined}
        onClick={() => {
          if (!inert) setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
      >
        <span
          className={[truncate ? 'min-w-0 truncate' : '', chosen ? '' : 'text-muted'].join(' ')}
        >
          {shown}
        </span>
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
              aria-label={option.description ? option.label : undefined}
              aria-description={option.description}
              aria-selected={value === option.value}
              aria-disabled={option.isDisabled || undefined}
              className="hover:bg-panel h-control flex items-center px-2 text-left text-sm aria-disabled:text-muted aria-disabled:hover:bg-transparent"
              onClick={() => {
                if (option.isDisabled) return;
                onChange(option.value);
                setOpen(false);
              }}
            >
              <span>{option.label}</span>
              {option.meta ? <span className="text-muted ml-auto pl-4">{option.meta}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
