/** A single choice in the inspector's wrapping options row. */
import { useId } from 'react';
import './editor-look.css';

export type RadioRowProps<T extends string> = {
  legend: string;
  options: readonly { value: T; label: string }[];
  value: string | null;
  onChange: (value: T) => void;
  inert?: boolean;
};

export function RadioRow<T extends string>({
  legend,
  options,
  value,
  onChange,
  inert,
}: RadioRowProps<T>) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-labelledby={id}
      aria-disabled={inert || undefined}
      title={inert ? 'Try this in the editor.' : undefined}
    >
      <fieldset className="demo-field demo-fieldset">
        <legend id={id} className="demo-label">
          {legend}
        </legend>
        <div className="demo-options">
          {options.map((option) => (
            <label
              key={option.value}
              className="demo-radio"
              data-on={value === option.value ? '' : undefined}
            >
              <span className="demo-radio-size" data-label={option.label} aria-hidden="true" />
              <span className="demo-radio-content">
                <input
                  type="radio"
                  name={id}
                  value={option.value}
                  checked={value === option.value}
                  disabled={inert}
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
                <span>{option.label}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
