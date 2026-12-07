/** Layout's Theme grid (ThemeSection.tsx, GridList.tsx and ColorChips.tsx). */
import { useId } from 'react';

export type ThemeListProps = {
  themes: readonly { id: string; name: string; swatches: readonly string[] }[];
  selected: string | null;
  onSelect: (id: string) => void;
};
// This is an interactive table: its rows have selection and keyboard navigation.
const GRID_SEMANTICS = { role: 'grid', 'aria-multiselectable': false } as const;

export function ThemeList({ themes, selected, onSelect }: ThemeListProps) {
  const label = useId();
  return (
    <div className="grid min-w-0 gap-1">
      <span id={label} className="text-xs text-ink-2">
        Theme
      </span>
      <table
        {...GRID_SEMANTICS}
        aria-labelledby={label}
        className="border-line block min-w-0 border-y"
      >
        <tbody className="block">
          {themes.map((theme, index) => (
            <tr
              key={theme.id}
              aria-label={`${theme.name}${theme.id === selected ? ' In use' : ''}`}
              aria-selected={theme.id === selected}
              tabIndex={theme.id === selected || (selected === null && index === 0) ? 0 : -1}
              className={`border-line flex min-h-control min-w-0 cursor-pointer items-center gap-2 border-t border-l-2 pr-3 pl-2.5 text-caption leading-[18px] first:border-t-0 ${theme.id === selected ? 'border-l-accent bg-panel' : 'border-l-transparent'}`}
              onClick={() => {
                if (theme.id !== selected) onSelect(theme.id);
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  if (theme.id !== selected) onSelect(theme.id);
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  const next =
                    (index + (event.key === 'ArrowDown' ? 1 : -1) + themes.length) % themes.length;
                  const row = event.currentTarget.parentElement?.children[next];
                  if (row instanceof HTMLElement) row.focus();
                }
              }}
            >
              <td className="flex min-w-0 flex-1 items-center gap-2">
                <span aria-hidden="true" className="flex h-4 w-8.5 shrink-0 gap-0.5">
                  {theme.swatches.slice(0, 3).map((color, i) => (
                    <span
                      key={`${i}-${color}`}
                      className="h-4 w-2.5 shrink-0 border border-line"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </span>
                <span className="min-w-0 flex-1 truncate">{theme.name}</span>
                {theme.id === selected ? (
                  <span className="text-muted text-[11px] leading-[14px] font-medium">In use</span>
                ) : null}
                <button
                  type="button"
                  aria-label={`More for ${theme.name}`}
                  aria-disabled="true"
                  title="Try this in the editor."
                  className="size-control inline-flex items-center justify-center"
                  onClick={(event) => event.stopPropagation()}
                >
                  <svg
                    aria-hidden="true"
                    className="size-icon"
                    viewBox="0 0 256 256"
                    fill="currentColor"
                  >
                    <path d="M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128Zm56-12a12,12,0,1,0,12,12A12,12,0,0,0,196,116ZM60,116a12,12,0,1,0,12,12A12,12,0,0,0,60,116Z" />
                  </svg>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
