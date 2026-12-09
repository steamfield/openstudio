import type { DragEvent, ReactNode } from 'react';
import { DropZone, FileTrigger } from 'react-aria-components';
import { Button } from './Button';
import { classes } from './classes';

/**
 * Dropzone: React Aria's DropZone with a dashed `line-control` edge, a serif
 * heading and a "Choose a file" Button that opens the file chooser through a
 * hidden file input (React Aria's FileTrigger). While a file is over it the
 * edge turns `accent` on an `accent-wash` fill, and the heading reads
 * `dropTitle` when one is given. The drop target is named by `title` alone.
 */

/** Props for {@link Dropzone}. */
interface DropzoneLook {
  /** The heading in `type-headline-small`, such as "Paste a table or drop a file". */
  title: string;
  /** The heading while a file is over the zone, such as "Drop the file to upload it". */
  dropTitle?: string;
  /** Copy under the heading. */
  children?: ReactNode;
  /** The chooser button's text. Defaults to "Choose a file". */
  chooseLabel?: string;
  /** Accepted extensions and media types, such as `['.csv', 'text/csv']`. */
  accept: readonly string[];
  /** Why the last file was refused; turns the edge `danger` and shows the reason. */
  error?: string;
}

/** Exactly one delivery mode: first-file selection, or all files in chooser/drop order. */
export type DropzoneProps = DropzoneLook &
  (
    | {
        /** Receives only the first dropped or chosen file. */ onFile: (file: File) => void;
        onFiles?: never;
      }
    | {
        /** Receives every file and enables multiple selection. */ onFiles: (files: File[]) => void;
        onFile?: never;
      }
  );

const DROPZONE_CLASSES =
  'grid justify-items-center gap-2 border border-dashed bg-canvas px-4 py-6 text-center text-ink-2 ' +
  'transition-chrome ' +
  // An inset outline thickens the edge to 2px without moving the content.
  'data-drop-target:border-accent data-drop-target:bg-accent-wash data-drop-target:text-ink ' +
  'data-drop-target:outline-2 data-drop-target:-outline-offset-2 data-drop-target:outline-accent';

/** A file drop target with a chooser button. */
export function Dropzone({
  title,
  dropTitle,
  children,
  chooseLabel = 'Choose a file',
  accept,
  onFile,
  onFiles,
  error,
}: DropzoneProps) {
  // React Aria's onDrop reads dropped files through webkitGetAsEntry, which returns
  // null for a script-built DataTransfer, so the drop is read from `dataTransfer.files`
  // in the capture phase, before DropZone stops the event.
  function acceptDropped(event: DragEvent) {
    acceptChosen(event.dataTransfer.files);
  }

  function acceptChosen(files: FileList | null) {
    const file = files?.item(0);
    if (files?.length && onFiles) onFiles(Array.from(files));
    else if (file) onFile?.(file);
  }

  return (
    <div onDropCapture={acceptDropped}>
      {/* Named by aria-label alone: a label slot would join React Aria's "DropZone" to it. */}
      <DropZone
        aria-label={title}
        className={classes(
          DROPZONE_CLASSES,
          error ? 'border-solid border-danger' : 'border-line-control',
        )}
      >
        {({ isDropTarget }) => (
          <>
            <p className="type-headline-small text-ink">
              {isDropTarget && dropTitle ? dropTitle : title}
            </p>
            {children && <div className="type-body">{children}</div>}
            <FileTrigger
              acceptedFileTypes={[...accept]}
              allowsMultiple={Boolean(onFiles)}
              onSelect={acceptChosen}
            >
              <Button>{chooseLabel}</Button>
            </FileTrigger>
            {error && (
              <p role="alert" className="type-body text-danger">
                {error}
              </p>
            )}
          </>
        )}
      </DropZone>
    </div>
  );
}
