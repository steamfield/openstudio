/** Imitates apps/web/src/ui/Segmented.tsx. */
import { useId } from 'react';
import './editor-look.css';

export type SegmentedRowProps<T extends string> = {
  legend: string;
  options: readonly { value: T; label: string }[];
  value: string | null;
  onChange: (value: T) => void;
  inert?: boolean;
};

export function SegmentedRow<T extends string>({
  legend,
  options,
  value,
  onChange,
  inert,
}: SegmentedRowProps<T>) {
  const id = useId();
  return (
    <div
      className="demo-segments"
      role="radiogroup"
      aria-label={legend}
      aria-disabled={inert || undefined}
      title={inert ? 'Try this in the editor.' : undefined}
    >
      {options.map((option) => (
        <label key={option.value} className="demo-segment">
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
