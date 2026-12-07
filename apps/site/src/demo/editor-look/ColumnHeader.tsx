/** Imitates apps/web/src/steps/data/ColumnHeader.tsx and the Read as section of ColumnMenu.tsx. */
import { useId, useState } from 'react';
import type { FieldType } from '../../lib/studio-data';

export type ColumnHeaderProps = {
  column: string;
  type: FieldType;
  label: string;
  summary: readonly string[];
  samples: readonly string[];
  showCard?: boolean;
  onRead?: (type: FieldType) => void;
  readTypes?: readonly FieldType[];
};
const ICONS: Record<FieldType, string> = {
  text: 'M208,56V88a8,8,0,0,1-16,0V64H136V192h24a8,8,0,0,1,0,16H96a8,8,0,0,1,0-16h24V64H64V88a8,8,0,0,1-16,0V56a8,8,0,0,1,8-8H200A8,8,0,0,1,208,56Z',
  number:
    'M224,88H175.4l8.47-46.57a8,8,0,0,0-15.74-2.86l-9,49.43H111.4l8.47-46.57a8,8,0,0,0-15.74-2.86L95.14,88H48a8,8,0,0,0,0,16H92.23L83.5,152H32a8,8,0,0,0,0,16H80.6l-8.47,46.57a8,8,0,0,0,6.44,9.3A7.79,7.79,0,0,0,80,224a8,8,0,0,0,7.86-6.57l9-49.43H144.6l-8.47,46.57a8,8,0,0,0,6.44,9.3A7.79,7.79,0,0,0,144,224a8,8,0,0,0,7.86-6.57l9-49.43H208a8,8,0,0,0,0-16H163.77l8.73-48H224a8,8,0,0,0,0-16Zm-76.5,64H99.77l8.73-48h47.73Z',
  date: 'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z',
};
export function ColumnHeader({
  column,
  type,
  label,
  summary,
  samples,
  showCard,
  onRead,
  readTypes = ['text', 'number', 'date'],
}: ColumnHeaderProps) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [menu, setMenu] = useState(false);
  const card = !menu && (showCard || hovered);
  return (
    <div className="relative grid gap-1 text-left">
      <button
        type="button"
        className={`inline-flex border border-transparent h-control items-center gap-2 rounded-xs px-3 text-xs leading-4 font-semibold text-ink-2 hover:bg-panel ${type === 'number' ? 'justify-self-end' : 'justify-self-start'}`}
        aria-label={`${column} column, ${label}. Open column menu`}
        aria-haspopup={onRead ? 'menu' : undefined}
        aria-expanded={onRead ? menu : undefined}
        aria-disabled={!onRead || undefined}
        title={!onRead ? 'Try this in the editor.' : undefined}
        aria-describedby={card ? id : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setMenu(false);
            setHovered(false);
          }
        }}
        onClick={() => {
          if (onRead) {
            setMenu(!menu);
            setHovered(false);
          }
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 256 256"
          className="size-4 shrink-0"
          fill="currentColor"
        >
          <path d={ICONS[type]} />
        </svg>
        {column}
      </button>
      {label !== { text: 'Text', number: 'Number', date: 'Date' }[type] && (
        <span className="px-3 text-[11px] leading-[14px] font-medium text-muted">{label}</span>
      )}
      {card && (
        <div
          role="tooltip"
          id={id}
          className="absolute top-full left-0 z-20 grid w-60 gap-2 border border-line-strong bg-canvas p-3 rounded-xs text-[11px] leading-[14px] font-medium text-ink shadow-[0_12px_32px_-12px_rgb(0_0_0/0.28)]"
        >
          <p className="font-semibold">{label}</p>
          {summary.map((line) => (
            <p key={line} className="text-ink-2">
              {line}
            </p>
          ))}
          <div className="grid gap-1">
            <p className="text-muted">First values</p>
            <ul className={type === 'number' ? 'text-right font-mono' : ''}>
              {samples.map((value, index) => (
                <li key={`${index}:${value}`}>{value}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {menu && (
        <div
          role="menu"
          aria-label={`${column} column`}
          className="absolute top-full left-0 z-20 grid min-w-40 gap-1 border border-line-strong bg-canvas p-1 rounded-xs text-xs leading-4 font-normal shadow-[0_12px_32px_-12px_rgb(0_0_0/0.28)]"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setMenu(false);
          }}
        >
          <p className="px-3 py-1 text-[11px] leading-[14px] text-muted">Read as</p>
          {(['Text', 'Number', 'Date'] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="menuitem"
              className="h-control px-3 text-left enabled:hover:bg-panel"
              aria-disabled={!readTypes.includes(name.toLowerCase() as FieldType) || undefined}
              title={
                !readTypes.includes(name.toLowerCase() as FieldType)
                  ? 'Try this in the editor.'
                  : undefined
              }
              onClick={() => {
                if (!readTypes.includes(name.toLowerCase() as FieldType)) return;
                setMenu(false);
                setHovered(false);
                onRead?.(name.toLowerCase() as FieldType);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
