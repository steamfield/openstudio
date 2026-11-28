import type { ReactNode } from 'react';

/**
 * Dropzone: React Aria's DropZone with a dashed `line-control` edge, a serif
 * heading and a "Choose a file" Button that opens the file chooser through a
 * hidden file input (React Aria's FileTrigger). While a file is over it the
 * edge turns `accent` on an `accent-wash` fill.
 */

/** Props for {@link Dropzone}. */
export interface DropzoneProps {
  /** The heading in `type-headline-small`, such as "Paste a table or drop a file". */
  title: string;
  /** Copy under the heading. */
  children?: ReactNode;
  /** The chooser button's text. Defaults to "Choose a file". */
  chooseLabel?: string;
  /** Accepted extensions and media types, such as `['.csv', 'text/csv']`. */
  accept: readonly string[];
  /** Called with the first file dropped or chosen. */
  onFile: (file: File) => void;
  /** Why the last file was refused; turns the edge `danger` and shows the reason. */
  error?: string;
}

/** A file drop target with a chooser button. */
export function Dropzone(_props: DropzoneProps) {
  return <span data-stub="Dropzone" />;
}
