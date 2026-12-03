/** One box for a new chart's data: paste a table, choose a file, or drop one on it. */

import { type DragEvent, useState } from 'react';
import { DropZone, FileTrigger } from 'react-aria-components';
import { Button, TextArea } from '../ui';
import { CHART_IMPORT_TYPES } from './new-chart-import';

/** Props for {@link ImportBox}. */
export interface ImportBoxProps {
  /** True while a chart is being created; every control is disabled. */
  pending: boolean;
  /** Creates the chart from the field's text. */
  onText(text: string): void;
  /** Creates the chart from a chosen or dropped file. */
  onFile(file: File): void;
}

/** A whole-box file target with a field and one explicit text-import action. */
export function ImportBox({ pending, onText, onFile }: ImportBoxProps) {
  const [text, setText] = useState('');
  const [over, setOver] = useState(false);

  function acceptChosen(files: FileList | null) {
    const file = files?.item(0);
    if (!pending && file) onFile(file);
  }

  // Capture reads script-built transfers too, whose webkitGetAsEntry returns null.
  function acceptDropped(event: DragEvent) {
    setOver(false);
    acceptChosen(event.dataTransfer.files);
  }

  function enter(event: DragEvent) {
    if (!pending && event.dataTransfer.types.includes('Files')) setOver(true);
  }

  function leave(event: DragEvent) {
    if (
      !(event.relatedTarget instanceof Node) ||
      !event.currentTarget.contains(event.relatedTarget)
    )
      setOver(false);
  }

  return (
    <fieldset
      aria-label="Paste a table or drop a file"
      disabled={pending}
      aria-busy={pending}
      onDropCapture={acceptDropped}
      onDragEnterCapture={enter}
      onDragLeaveCapture={leave}
      className="min-w-0 flex-1"
    >
      <DropZone
        aria-label="Paste a table or drop a file"
        isDisabled={pending}
        className={`border p-6 transition-chrome ${
          over && !pending
            ? 'border-accent bg-accent-wash outline-2 -outline-offset-2 outline-accent'
            : 'border-dashed border-line-control bg-canvas'
        }`}
      >
        <div className="grid gap-1 pb-4">
          <h2 className="type-headline-small text-ink">
            {over && !pending ? 'Drop to import' : 'Paste a table or drop a file'}
          </h2>
          <p className="type-body text-ink-2">
            Copy cells from a spreadsheet and paste them here, or anywhere on this page.
          </p>
        </div>
        <TextArea
          label="Your data"
          placeholder={'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421'}
          rows={12}
          isMono
          value={text}
          onChange={setText}
          isDisabled={pending}
        />
        <div className="flex flex-wrap items-center gap-3 pt-4">
          <FileTrigger acceptedFileTypes={[...CHART_IMPORT_TYPES]} onSelect={acceptChosen}>
            <Button isDisabled={pending}>Choose a file</Button>
          </FileTrigger>
          <span className="flex gap-1">
            {['CSV', 'TSV', 'XLSX', 'JSON'].map((format) => (
              <span key={format} className="type-caption border border-line px-1 text-ink-2">
                {format}
              </span>
            ))}
          </span>
          <span className="type-caption text-muted">Up to 5 MB and 20,000 rows</span>
          <div className="ml-auto">
            <Button
              variant="primary"
              isDisabled={pending || !text.trim()}
              onPress={() => onText(text)}
            >
              {pending ? 'Creating chart' : 'Create chart'}
            </Button>
          </div>
        </div>
      </DropZone>
    </fieldset>
  );
}
