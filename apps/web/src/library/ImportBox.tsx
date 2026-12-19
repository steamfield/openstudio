/** One box for a new chart's data: paste a table, choose a file, or drop one on it. */

import { useEffect, useRef } from 'react';
import { DropZone, FileTrigger } from 'react-aria-components';
import { Button, TextArea } from '../ui';
import { CHART_IMPORT_TYPES } from './new-chart-import';

/** Props for {@link ImportBox}. */
export interface ImportBoxProps {
  /** True while a chart is being created; every control is disabled. */
  pending: boolean;
  /** The draft shared with the new chart screen so sample actions stay out of a paste. */
  text: string;
  onChange(text: string): void;
  /** Visible lines in the field; the empty library draws a shorter one. Defaults to 12. */
  rows?: number;
  /** Creates the chart from the field's text. */
  onText(text: string): void;
  /** Creates the chart from a chosen or dropped file. */
  onFile(file: File): void;
}

/** A whole-box file target with a field and one explicit text-import action. */
export function ImportBox({ pending, text, onChange, rows = 12, onText, onFile }: ImportBoxProps) {
  // React Aria's acceptance callback sees MIME types, which cannot distinguish
  // a text/plain file from a text drag. Read only that native metadata here.
  const fileDrag = useRef(true);
  const dropZone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = dropZone.current;
    const readKind = (event: DragEvent) => {
      fileDrag.current = event.dataTransfer?.types.includes('Files') ?? false;
    };
    node?.addEventListener('dragenter', readKind);
    return () => node?.removeEventListener('dragenter', readKind);
  }, []);

  function acceptChosen(files: FileList | null) {
    const file = files?.item(0);
    if (!pending && file) onFile(file);
  }

  return (
    <fieldset
      aria-label="Paste a table or drop a file"
      disabled={pending}
      aria-busy={pending}
      className="min-w-0 flex-1"
    >
      <DropZone
        isDisabled={pending}
        ref={dropZone}
        getDropOperation={() => (fileDrag.current ? 'copy' : 'cancel')}
        onDrop={async (event) => {
          const item = event.items.find((item) => item.kind === 'file');
          if (!pending && item?.kind === 'file') onFile(await item.getFile());
        }}
        className={({ isDropTarget }) =>
          `border p-6 transition-chrome ${
            isDropTarget
              ? 'border-accent bg-accent-wash outline-2 -outline-offset-2 outline-accent'
              : 'border-dashed border-line-control bg-canvas'
          }`
        }
      >
        {({ isDropTarget }) => (
          <>
            <div className="grid gap-1 pb-4">
              <h2 className="type-headline-small text-ink">
                {isDropTarget ? 'Drop to import' : 'Paste a table or drop a file'}
              </h2>
              <p className="type-body text-ink-2">
                Paste spreadsheet cells or an OpenData chart here or anywhere on this page.
              </p>
            </div>
            <TextArea
              label="Your data"
              placeholder={'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421'}
              rows={rows}
              isMono
              value={text}
              onChange={onChange}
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
          </>
        )}
      </DropZone>
    </fieldset>
  );
}
