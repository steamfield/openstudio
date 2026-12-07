/** Publish's portable-folder controls. Downloads, navigation and clipboard writes stay in the editor. */
import { useId } from 'react';
import { DraftField } from './DraftField';
import { SegmentedRow } from './SegmentedRow';
import { SwitchRow } from './SwitchRow';

export type EmbedPanelProps = {
  address: string;
  code: 'responsive' | 'iframe';
  columns: readonly string[];
  selected: readonly string[];
  onAddress: (value: string) => void;
  onCode: (value: 'responsive' | 'iframe') => void;
  onData: (columns: string[]) => void;
};

export function EmbedPanel({
  address,
  code,
  columns,
  selected,
  onAddress,
  onCode,
  onData,
}: EmbedPanelProps) {
  const id = useId();
  const base = `${address.trim().replace(/\/+$/, '') || 'https://YOUR-SITE'}/more-trips-each-year/`;
  const snippet =
    code === 'responsive'
      ? `<div data-openstudio="${base}" title="More trips each year"></div>\n<script async src="${base}embed.js"></script>`
      : `<iframe src="${base}index.html" title="More trips each year" width="100%" height="400" style="border:0"></iframe>`;
  return (
    <div className="grid min-w-0 gap-3 text-caption leading-[18px] [&_.demo-hint]:text-caption [&_.demo-label]:text-label [&_.demo-input]:text-caption [&_.demo-segments]:gap-0 [&_.demo-segments]:border-b-0 [&_.demo-segment]:mb-0 [&_.demo-segment]:border [&_.demo-segment]:border-line-control [&_.demo-segment]:px-2 [&_.demo-segment]:text-caption [&_.demo-segment]:text-ink [&_.demo-segment:has(input:checked)]:bg-ink [&_.demo-segment:has(input:checked)]:text-canvas [&_.demo-segment:has(input:checked)]:border-ink">
      <h3 className="demo-label">Embed</h3>
      <p className="demo-hint">
        A folder to upload to your own site: the page, the chart’s data, the script, the fonts and a
        fallback image.
      </p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="h-control border-line-control rounded-xs border px-3 text-caption"
          onClick={(event) => event.preventDefault()}
        >
          Download embed
        </button>
        <button
          type="button"
          className="h-control px-2 text-label text-muted"
          title="Try this in the editor."
          aria-disabled="true"
        >
          Test locally
        </button>
      </div>
      <DraftField
        field="address"
        label="Site address"
        value={address}
        draft={null}
        disabled={false}
        onDraft={onAddress}
        onCommit={onAddress}
      />
      <p className="demo-hint">
        Where you upload the folder. The embed code uses it; left empty, the code keeps a
        placeholder to replace.
      </p>
      <div className="flex items-center justify-between gap-3">
        <span className="demo-label">Code</span>
        <SegmentedRow
          legend="Code"
          options={[
            { value: 'responsive', label: 'Responsive' },
            { value: 'iframe', label: 'Iframe' },
          ]}
          value={code}
          onChange={onCode}
        />
      </div>
      <section aria-labelledby={id} className="border-line grid min-w-0 gap-2 border p-2">
        <div className="flex items-center justify-between">
          <span className="demo-label" id={id}>
            Embed code
          </span>
          <button
            type="button"
            className="h-control border-line-control rounded-xs border px-3 text-caption"
            onClick={(event) => event.preventDefault()}
          >
            Copy
          </button>
        </div>
        <pre className="text-caption min-w-0 whitespace-pre-wrap break-all">
          <code>{snippet}</code>
        </pre>
      </section>
      <p className="demo-hint">
        {code === 'responsive'
          ? 'The chart sizes itself to the article.'
          : 'An iframe keeps a fixed height. Use Responsive if your site allows scripts.'}
      </p>
      <SwitchRow
        label="Get the data"
        on={selected.length > 0}
        onChange={(on) => onData(on ? [...columns] : [])}
      />
      {selected.length > 0 ? (
        <>
          <fieldset aria-label="Columns readers can download" className="grid gap-1 pl-7">
            {columns.map((column) => (
              <label className="demo-check" key={column}>
                <input
                  type="checkbox"
                  checked={selected.includes(column)}
                  disabled={selected.length === 1 && selected[0] === column}
                  onChange={(event) =>
                    onData(
                      columns.filter((name) =>
                        name === column ? event.target.checked : selected.includes(name),
                      ),
                    )
                  }
                />
                <span>{column}</span>
              </label>
            ))}
            {selected.length === 1 ? (
              <p className="demo-hint">Choose at least one column, or turn off Get the data.</p>
            ) : null}
          </fieldset>
          <p className="demo-hint">
            Readers get these columns as a CSV file from a link under the chart.
          </p>
        </>
      ) : null}
    </div>
  );
}
