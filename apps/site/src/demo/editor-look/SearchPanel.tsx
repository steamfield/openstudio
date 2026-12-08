/** Site-written counterpart of FindDataSearchForm and DatasetRow in the editor.
 * Starts from the landing's SearchPanel field and row. All results are supplied by the caller.
 */
import { useId } from 'react';
import './editor-look.css';
export type SearchDataset = {
  ref: string;
  name: string;
  provider: string;
  rows?: number;
  period?: string;
  periodYears?: readonly [number, number];
  description?: string;
};
export type SearchPanelProps = {
  query: string;
  onQuery: (query: string) => void;
  onSearch: () => void;
  results: readonly SearchDataset[];
  selected?: string;
  onSelect: (ref: string) => void;
};
/** CoverageBar's accessible name and clamped axis, copied from the editor. */
export function Coverage({ years }: { years: readonly [number, number] }) {
  const to = new Date().getFullYear();
  const start = Math.max(1980, Math.min(to, Math.min(...years)));
  const end = Math.max(1980, Math.min(to, Math.max(...years)));
  const span = Math.max(1, to + 1 - 1980);
  return (
    <svg
      role="img"
      aria-label={`Covers ${start} to ${end}`}
      viewBox="0 0 100 6"
      className="h-2 w-32"
    >
      <rect x="0" y="2" width="100" height="2" fill="var(--color-line)" />
      <rect
        x={((start - 1980) / span) * 100}
        y="0"
        width={((end + 1 - start) / span) * 100}
        height="6"
        fill="var(--brand-bar)"
      />
    </svg>
  );
}
export function SearchPanel({
  query,
  onQuery,
  onSearch,
  results,
  selected,
  onSelect,
}: SearchPanelProps) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-4">
      <h3 className="demo-label">Public data</h3>
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (query.trim()) onSearch();
        }}
      >
        <label htmlFor={id} className="demo-label">
          Search public data
        </label>
        <div className="flex gap-2">
          <input
            id={id}
            type="text"
            className="demo-input min-w-0"
            placeholder="Rent by state since 2015"
            maxLength={500}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
          <button type="submit" className="demo-option" disabled={!query.trim()}>
            Search
          </button>
        </div>
      </form>
      <p className="demo-hint">Your search is sent to OpenData.</p>
      {results.length ? (
        <>
          <output aria-label="Search status" className="demo-hint">
            {results.length} {results.length === 1 ? 'dataset' : 'datasets'} found. The bar shows
            the years each one covers, from 1980 to today.
          </output>
          <div role="listbox" aria-label="Search results" className="border-line-strong border-t">
            {results.map((dataset, index) => (
              <div
                key={dataset.ref}
                role="option"
                aria-label={dataset.name}
                aria-selected={selected === dataset.ref}
                tabIndex={selected === dataset.ref ? 0 : -1}
                className="border-line grid cursor-pointer gap-2 border-b px-4 py-3 text-sm aria-selected:bg-panel"
                onClick={() => onSelect(dataset.ref)}
                onKeyDown={(event) => {
                  const next =
                    event.key === 'ArrowDown'
                      ? results[Math.min(index + 1, results.length - 1)]
                      : event.key === 'ArrowUp'
                        ? results[Math.max(0, index - 1)]
                        : dataset;
                  if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
                    event.preventDefault();
                    onSelect(next.ref);
                    const options =
                      event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
                        '[role="option"]',
                      );
                    options?.[results.indexOf(next)]?.focus({ preventScroll: true });
                  }
                }}
              >
                <span className="font-semibold">{dataset.name}</span>
                <span className="text-muted">{dataset.period ?? 'No period'}</span>
                {dataset.periodYears ? (
                  <span aria-hidden="true">
                    <Coverage years={dataset.periodYears} />
                  </span>
                ) : null}
                <span className="text-muted">
                  {dataset.provider.toUpperCase()}
                  {dataset.rows === undefined
                    ? ''
                    : ` · ${dataset.rows.toLocaleString('en-US')} rows${dataset.rows > 20_000 ? ', too large to chart directly' : ''}`}
                </span>
                {dataset.description ? <p>{dataset.description}</p> : null}
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
