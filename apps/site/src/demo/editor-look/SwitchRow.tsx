/** Site-written chrome for apps/web/src/ui/Switch.tsx. */
import './editor-look.css';

export type SwitchRowProps = {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  /** Shows the switch but leaves it to the walkthrough. */
  inert?: boolean;
};

export function SwitchRow({ label, on, onChange, inert }: SwitchRowProps) {
  return (
    <label className="text-ink min-h-control inline-flex w-fit cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={on}
        aria-checked={on}
        disabled={inert}
        aria-disabled={inert || undefined}
        title={inert ? 'Try this in the editor.' : undefined}
        onChange={(event) => {
          if (!inert) onChange(event.target.checked);
        }}
      />
      <span
        aria-hidden="true"
        data-on={on ? '' : undefined}
        className="h-icon border-line-control bg-canvas data-on:border-ink data-on:bg-ink flex w-7 shrink-0 items-center rounded-xs border px-1 data-on:justify-end peer-focus-visible:outline-2"
      >
        <span className="bg-muted size-2 in-data-on:bg-canvas" />
      </span>
      <span>{label}</span>
    </label>
  );
}
