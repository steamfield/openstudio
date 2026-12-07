/** Site-written counterpart of apps/web/src/ui/ToolButtons.tsx. */
import './editor-look.css';
export type ToolButtonsProps<T extends string> = {
  label: string;
  options: readonly { value: T; label: string; isDisabled?: boolean }[];
  value: T | null;
  onChange: (value: T | null) => void;
};
export function ToolButtons<T extends string>({
  label,
  options,
  value,
  onChange,
}: ToolButtonsProps<T>) {
  return (
    <fieldset
      aria-label={label}
      className="inline-flex h-control overflow-hidden rounded-xs border border-line-strong bg-canvas"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={option.isDisabled}
          className="inline-flex h-full flex-1 cursor-pointer bg-canvas items-center justify-center gap-2 border-l border-line-strong px-3 text-label text-ink-2 transition-chrome first:border-l-0 hover:bg-panel hover:text-ink aria-pressed:bg-ink aria-pressed:text-canvas disabled:cursor-not-allowed disabled:bg-panel disabled:text-muted focus-visible:focus-ring-inset"
          onClick={() => onChange(value === option.value ? null : option.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onChange(null);
          }}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
