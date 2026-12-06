/** Imitates apps/web/src/steps/visualize/refine/HighlightRows.tsx. */
import './editor-look.css';

export type CheckRowProps = {
  series: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  inert?: boolean;
  className?: string;
};

export function CheckRow({
  series,
  checked,
  onChange,
  inert,
  className = 'demo-check',
}: CheckRowProps) {
  return (
    <label className={className} data-on={checked ? '' : undefined}>
      <input
        type="checkbox"
        aria-label={`Highlight ${series}`}
        checked={checked}
        disabled={inert}
        aria-disabled={inert || undefined}
        title={inert ? 'Try this in the editor.' : undefined}
        onClick={(event) => {
          if (inert) event.preventDefault();
        }}
        onChange={(event) => {
          if (!inert) onChange(event.target.checked);
        }}
      />
      <span>{series || 'Blank series'}</span>
    </label>
  );
}
