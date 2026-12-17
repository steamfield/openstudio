/**
 * The workbook sheet the import dialog holds while replacing data: the table it read, and the
 * caption that tells the author it is the data a "Replace data" press will use.
 */

import type { ImportedData } from '@openstudio/core/document';
import type { JSX } from 'react';
import { Button } from '../../ui';

/** A sheet read from a workbook and kept until the author imports, clears or changes the input. */
export interface HeldSheet {
  table: ImportedData;
  /** What the caption says, such as `Sheet “Rates” from rates.xlsx`. */
  label: string;
}

/**
 * The caption for a sheet chosen from `sheetCount` sheets of `fileName`: the sheet and the file
 * when the workbook has several, the file alone when it has one.
 * @throws Never.
 */
export function heldSheetLabel(fileName: string, sheetName: string, sheetCount: number): string {
  return sheetCount > 1 ? `Sheet “${sheetName}” from ${fileName}` : fileName;
}

/** Names the held sheet, with a "Clear" button that drops it. */
export function HeldSheetCaption({
  held,
  onClear,
}: {
  held: HeldSheet;
  onClear: () => void;
}): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="type-caption wrap-anywhere text-muted">{held.label}</p>
      <Button variant="secondary" onPress={onClear}>
        Clear
      </Button>
    </div>
  );
}
