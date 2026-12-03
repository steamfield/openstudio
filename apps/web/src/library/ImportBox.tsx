/** One box for a new chart's data: type or paste a table, choose a file, or drop one on it. */

/** Props for {@link ImportBox}. */
export interface ImportBoxProps {
  /** True while a chart is being created; every control is disabled. */
  pending: boolean;
  /** Creates the chart from the field's text. */
  onText(text: string): void;
  /** Creates the chart from a chosen or dropped file. */
  onFile(file: File): void;
}

/** Scaffold: built in phase 4 lane a. */
export function ImportBox(_props: ImportBoxProps) {
  return null;
}
