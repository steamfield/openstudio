/** Imitates apps/web/src/ui/Segmented.tsx. */
import { useId } from 'react';
import './editor-look.css';

export type SegmentedRowProps<T extends string> = {
  legend: string;
  options: readonly { value: T; label: string }[];
  value: string | null;
  onChange: (value: T) => void;
  inert?: boolean;
  /** The editor's full-width framed Segmented, rather than the landing's tab-like row. */
  framed?: boolean;
};

export function SegmentedRow<T extends string>({
  legend,
  options,
  value,
  onChange,
  inert,
  framed = false,
}: SegmentedRowProps<T>) {
  const id = useId();
  return (
    <div
      className={
        framed
          ? 'border-line-strong bg-canvas flex h-control w-full overflow-hidden rounded-xs border pointer-coarse:h-control-touch'
          : 'demo-segments'
      }
      role="radiogroup"
      aria-label={legend}
      aria-disabled={inert || undefined}
      title={inert ? 'Try this in the editor.' : undefined}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={
            framed
              ? 'border-line-strong text-ink-2 hover:bg-panel has-checked:bg-ink has-checked:text-canvas has-focus-visible:focus-ring relative inline-flex h-full flex-1 cursor-pointer items-center justify-center border-l px-3 text-label first:border-l-0'
              : 'demo-segment'
          }
        >
          <input
            type="radio"
            name={id}
            className="sr-only"
            value={option.value}
            checked={value === option.value}
            aria-disabled={inert || undefined}
            title={inert ? 'Try this in the editor.' : undefined}
            onClick={(event) => {
              if (inert) event.preventDefault();
            }}
            onKeyDown={(event) => {
              if (inert && event.key !== 'Tab') event.preventDefault();
            }}
            onChange={() => {
              if (!inert) onChange(option.value);
            }}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
