/** Imitates the mixed-column Notice in apps/web/src/steps/data/ColumnNotices.tsx. */
export function ColumnNotice({
  column,
  matched,
  total,
  row,
  value,
  onRead,
}: {
  column: string;
  matched: number;
  total: number;
  row: number;
  value: string;
  onRead: () => void;
}) {
  return (
    <section aria-label="Column notices">
      <output className="flex flex-col gap-2 border-t border-t-line-strong border-b border-b-line py-3 text-[13px] leading-[18px] text-ink-2">
        <p className="flex items-center gap-2 font-semibold text-warning">
          <svg
            aria-hidden="true"
            viewBox="0 0 256 256"
            className="size-4 shrink-0"
            fill="currentColor"
          >
            <path d="M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z" />
          </svg>
          {column} has mixed values
        </p>
        <p>
          {column} is read as text. {matched} of {total} values look like numbers. Row {row} holds “
          {value}”. A chart cannot use this column for values until it is a number.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="h-control rounded-xs border border-line-strong px-3 text-xs leading-4 font-normal text-ink"
            aria-disabled="true"
            title="Try this in the editor."
          >
            Go to row {row}
          </button>
          <button
            type="button"
            className="h-control rounded-xs border border-line-strong px-3 text-xs leading-4 font-normal text-ink"
            onClick={onRead}
          >
            Read as number, leave row {row} empty
          </button>
        </div>
      </output>
    </section>
  );
}
