/** The new-chart ImportBox in apps/web/src/library/ImportBox.tsx, with a demo-owned file handler. */
import { useState } from 'react';
import { InertControl } from '../react/WalkthroughIsland';
import './editor-look.css';

export type DropzoneProps = {
  onFile: (file: File) => void;
  /** The demo's chooser can use its fixture without opening a system dialog. */
  onChoose: () => void;
};

// The player currently needs an explicit group role for fieldsets.
const FILE_GROUP = { role: 'group' as const };

export function Dropzone({ onFile, onChoose }: DropzoneProps) {
  const [over, setOver] = useState(false);
  return (
    <fieldset {...FILE_GROUP} aria-label="Paste a table or drop a file" className="min-w-0">
      <section
        aria-label="File drop target"
        className={`border border-dashed p-6 ${over ? 'border-accent bg-panel' : 'border-line-control bg-canvas'}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const file = event.dataTransfer.files.item(0);
          if (file) onFile(file);
        }}
      >
        <div className="grid gap-1 pb-4">
          <h2
            style={{
              font: '500 20px/26px var(--font-display)',
              letterSpacing: '-0.01em',
              margin: 0,
            }}
          >
            {over ? 'Drop to import' : 'Paste a table or drop a file'}
          </h2>
          <p className="text-ink-2 text-[13px] leading-[18px]">
            Copy cells from a spreadsheet and paste them here, or anywhere on this page.
          </p>
        </div>
        <textarea
          aria-label="Your data"
          rows={12}
          value=""
          readOnly
          disabled
          title="Try this in the editor."
          placeholder={'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421'}
          className="border-line-control bg-canvas text-ink placeholder:text-muted block w-full resize-y rounded-xs border px-2 py-1 font-mono text-xs leading-4"
        />
        <div className="flex flex-wrap items-center gap-3 pt-4">
          <button
            type="button"
            className="demo-option text-xs! leading-4! font-normal!"
            onClick={onChoose}
          >
            Choose a file
          </button>
          <span className="flex gap-1">
            {['CSV', 'TSV', 'XLSX', 'JSON'].map((format) => (
              <span key={format} className="border-line text-ink-2 border px-1 text-caption">
                {format}
              </span>
            ))}
          </span>
          <span className="text-muted text-caption">Up to 5 MB and 20,000 rows</span>
          <InertControl>
            {(props) => (
              <button
                {...props}
                type="button"
                className="demo-option text-xs! leading-4! font-normal!"
              >
                Create chart
              </button>
            )}
          </InertControl>
        </div>
      </section>
    </fieldset>
  );
}
