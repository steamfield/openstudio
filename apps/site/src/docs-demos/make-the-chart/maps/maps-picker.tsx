/**
 * The geography picker's chrome (GeographyPicker, GeographySetList and UploadBoundariesRow in
 * apps/web), drawn in the panel in place of the gallery rather than as a modal. Only Cancel and
 * Use US states are live; the search, the other sets and Upload boundaries belong to the editor.
 */
import { useId } from 'react';
import { InertControl } from '../../../demo';
import { PLACE } from './maps-project';

/** One set as the picker lists it: its name, its match count and its line of keys and source. */
type SetRow = { name: string; count: string; detail: string };

/**
 * The three sets the walkthrough does not use, as the editor lists them for this table (checked in
 * the running editor with the same rows: none of the state names matches them).
 */
const OTHER_SETS: readonly SetRow[] = [
  {
    name: 'World countries',
    count: 'None match',
    detail: 'Country names or codes. Source: Natural Earth',
  },
  {
    name: 'US counties',
    count: 'None match',
    detail: 'Census codes, or county and state names. Source: US Census Bureau',
  },
  {
    name: 'Europe countries',
    count: 'None match',
    detail: 'Country names or codes. Source: Natural Earth',
  },
];

const US_STATES_DETAIL = 'State names, postal codes or Census codes. Source: US Census Bureau';

function SetOption({ row, selected }: { row: SetRow; selected: boolean }) {
  return (
    // Focusable from script only: the lookalike's list is inert, so it adds no tab stops.
    <div
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      aria-label={`${row.name} ${row.count} ${row.detail}`}
      className={`grid gap-0.5 px-2 py-2 text-sm ${selected ? 'bg-panel font-semibold' : ''}`}
    >
      <span className="flex justify-between gap-2">
        <span className="text-ink">{row.name}</span>
        <span className="text-caption text-ink-2 font-normal">{row.count}</span>
      </span>
      <span className="text-caption text-muted font-normal">{row.detail}</span>
    </div>
  );
}

/**
 * The picker over a table whose State column matches `count` ("50 of 51 match", or null while the
 * boundaries load). `onUse` confirms US states; `onCancel` closes it with no change.
 */
export function GeographyPicker({
  count,
  onUse,
  onCancel,
}: {
  count: string | null;
  onUse: () => void;
  onCancel: () => void;
}) {
  const title = useId();
  const states: SetRow = { name: 'US states', count: count ?? '', detail: US_STATES_DETAIL };
  return (
    <section
      role="dialog"
      aria-labelledby={title}
      className="border-line-strong bg-canvas grid gap-3 border p-4"
    >
      <h3 id={title} className="font-display text-xl leading-6 font-medium">
        Choose a geography for the map
      </h3>
      <p className="text-sm">
        Counts are places matched from your <strong>{PLACE}</strong> column.
      </p>
      <input
        type="search"
        aria-label="Search geographies"
        placeholder="Search geographies"
        className="demo-input"
        readOnly
        aria-disabled="true"
        title="Try this in the editor."
      />
      <div role="listbox" aria-label="Geographies" className="border-line grid border-y">
        <SetOption row={OTHER_SETS[0] as SetRow} selected={false} />
        <SetOption row={states} selected />
        {OTHER_SETS.slice(1).map((row) => (
          <SetOption key={row.name} row={row} selected={false} />
        ))}
      </div>
      <InertControl>
        {(props) => (
          <button {...props} type="button" className="grid gap-0.5 text-left text-sm">
            Upload boundaries
            <span className="text-caption text-muted">GeoJSON or TopoJSON, up to 10 MB</span>
          </button>
        )}
      </InertControl>
      <div className="border-line flex justify-end gap-2 border-t pt-3">
        <button type="button" className="demo-option" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="demo-option" onClick={onUse}>
          Use US states
        </button>
      </div>
    </section>
  );
}
