import type { JSX } from 'react';

/**
 * Lane a. The Data step's toolbar row, over the grid. Carries DataStep.tsx's
 * header row and the count from DataEditor.tsx:35-37.
 *
 * Contract, in order:
 * - Button "Import data" (secondary; Proceed is the screen's primary), which
 *   dispatches `dialogOpened` 'import'.
 * - Ghost icon Buttons "Undo" (`undo`) and "Redo" (`redo`), disabled without
 *   `canUndo` / `canRedo`. They must stay: the canvas toolbar is hidden on Data,
 *   and specs press them there by name.
 * - The count "N rows, M fields" in `type-caption`, from the source rows and
 *   `gridColumns`.
 * - Segmented "Data view": "Source data", "Prepared data" (`dataViewChanged`).
 * - Buttons "Download source CSV" (source.csv, the source rows) and "Download
 *   plotted CSV" (plotted.csv, the spec's rows), through `saveFile`.
 */

/** The Data toolbar. */
export function DataToolbar(): JSX.Element {
  return <div data-stub="DataToolbar" />;
}
