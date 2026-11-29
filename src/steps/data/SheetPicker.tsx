/**
 * Asks which sheet of a workbook to import: a "Which sheet?" dialog with one radio per sheet,
 * and the `useSheetChoice` hook that opens it and resolves with the author's answer, so an
 * import can await the choice like any other step of reading a file.
 */

import { type JSX, useEffect, useRef, useState } from 'react';
import type { WorkbookSheet } from '../../charts/xlsx';
import { Button, Dialog, RadioGroup } from '../../ui';

/** Props for {@link SheetPicker}. */
export interface SheetPickerProps {
  /** The workbook's sheets, in its order; the first starts chosen. */
  sheets: readonly WorkbookSheet[];
  /** Called with the chosen sheet when the author confirms. */
  onChoose: (sheet: WorkbookSheet) => void;
  /** Called when the author dismisses the dialog with Escape, Cancel or Close. */
  onCancel: () => void;
}

/** Dialog "Which sheet?": a radio per sheet name, with Cancel and "Import sheet". */
export function SheetPicker({ sheets, onChoose, onCancel }: SheetPickerProps): JSX.Element {
  const [chosen, setChosen] = useState(sheets[0]?.name ?? '');
  const options = sheets.map(({ name }) => ({ value: name, label: name }));
  const chosenSheet = sheets.find(({ name }) => name === chosen);
  return (
    <Dialog
      title="Which sheet?"
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
      actions={
        <>
          <Button onPress={onCancel}>Cancel</Button>
          <Button
            variant="primary"
            isDisabled={!chosenSheet}
            onPress={() => chosenSheet && onChoose(chosenSheet)}
          >
            Import sheet
          </Button>
        </>
      }
    >
      <p>This workbook has {sheets.length} sheets. Choose the one to import.</p>
      <RadioGroup label="Sheet" options={options} value={chosen} onChange={setChosen} />
    </Dialog>
  );
}

/** What {@link useSheetChoice} gives its component. */
export interface SheetChoice {
  /**
   * Resolves with the sheet to import: the only sheet straight away, otherwise the one the author
   * picks in the dialog, or null when they dismiss it or the component unmounts first.
   */
  chooseSheet: (sheets: readonly WorkbookSheet[]) => Promise<WorkbookSheet | null>;
  /** The open picker to render, or null while no choice is pending. */
  sheetPicker: JSX.Element | null;
}

interface PendingChoice {
  sheets: readonly WorkbookSheet[];
  resolve: (sheet: WorkbookSheet | null) => void;
}

/** Opens {@link SheetPicker} on demand and resolves with the author's choice. */
export function useSheetChoice(): SheetChoice {
  const [pending, setPending] = useState<PendingChoice | null>(null);
  const pendingRef = useRef<PendingChoice | null>(null);
  // An unmount answers the open question with null, so an awaiting import does not hang.
  useEffect(() => () => pendingRef.current?.resolve(null), []);

  function settle(sheet: WorkbookSheet | null) {
    pendingRef.current?.resolve(sheet);
    pendingRef.current = null;
    setPending(null);
  }

  function chooseSheet(sheets: readonly WorkbookSheet[]): Promise<WorkbookSheet | null> {
    if (sheets.length === 1) return Promise.resolve(sheets[0]);
    return new Promise((resolve) => {
      pendingRef.current = { sheets, resolve };
      setPending(pendingRef.current);
    });
  }

  const sheetPicker = pending && (
    <SheetPicker sheets={pending.sheets} onChoose={settle} onCancel={() => settle(null)} />
  );
  return { chooseSheet, sheetPicker };
}
