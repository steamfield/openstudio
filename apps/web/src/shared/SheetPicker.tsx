/**
 * Asks which sheet of a workbook to import: a "Which sheet?" dialog with one radio per sheet,
 * and the `useSheetChoice` hook that opens it and resolves with the author's answer, so an
 * import can await the choice like any other step of reading a file.
 */

import { type JSX, useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogPresence, RadioGroup } from '../ui';

/** The part of a sheet the picker needs: its name, unique within the workbook. */
export interface NamedSheet {
  name: string;
}

/** Props for {@link SheetPicker}. */
export interface SheetPickerProps {
  /** The workbook's sheets, in its order; the first starts chosen. */
  sheets: readonly NamedSheet[];
  /** Called with the chosen sheet when the author confirms. */
  onChoose: (sheet: NamedSheet) => void;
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
  chooseSheet: <Sheet extends NamedSheet>(sheets: readonly Sheet[]) => Promise<Sheet | null>;
  /** The open picker to render, or null while no choice is pending. */
  sheetPicker: JSX.Element | null;
}

interface PendingChoice {
  sheets: readonly NamedSheet[];
  resolve: (sheet: NamedSheet | null) => void;
}

/** Opens {@link SheetPicker} on demand and resolves with the author's choice. */
export function useSheetChoice(): SheetChoice {
  const [pending, setPending] = useState<PendingChoice | null>(null);
  const pendingRef = useRef<PendingChoice | null>(null);
  // An unmount answers the open question with null, so an awaiting import does not hang.
  useEffect(() => () => pendingRef.current?.resolve(null), []);

  function settle(sheet: NamedSheet | null) {
    pendingRef.current?.resolve(sheet);
    pendingRef.current = null;
    setPending(null);
  }

  function chooseSheet<Sheet extends NamedSheet>(sheets: readonly Sheet[]): Promise<Sheet | null> {
    if (sheets.length === 1) return Promise.resolve(sheets[0]);
    return new Promise<Sheet | null>((resolve) => {
      // The picker only answers with one of `sheets`, so the answer is a `Sheet`.
      pendingRef.current = { sheets, resolve: (sheet) => resolve(sheet as Sheet | null) };
      setPending(pendingRef.current);
    });
  }

  const sheetPicker = (
    <DialogPresence>
      {pending && (
        <SheetPicker sheets={pending.sheets} onChoose={settle} onCancel={() => settle(null)} />
      )}
    </DialogPresence>
  );
  return { chooseSheet, sheetPicker };
}
