/**
 * How the Color section applies its edits and keeps what was not applied. Every control runs its
 * operation on the plain run path (`applyInDialog`), since no Color operation needs the map's
 * boundaries (`geographyNeededBy` names none of them). A refusal is kept beside the project it was
 * refused on (`useHeldUntilChange`, as the Match presses keep theirs), so it disappears with the
 * next edit, an undo or an outside change. A note about what an applied press removed is kept
 * beside the project the press made, and goes the same way. Custom breaks the
 * operation refused stay as typed until the author fixes them, which is the only Color state that
 * is not read from the spec.
 */
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { useEditor } from '../../../../editor/EditorProvider';
import { colorScaleInput, withBreaks } from './scale-choices';
import { useHeldUntilChange } from './use-held-until-change';

/** Custom breaks `map.setColorScale` refused, with its sentence and the field that was edited. */
export interface BreakDraft {
  breaks: number[];
  message: string;
  editedIndex: number;
}

/** What {@link useColorEdits} returns. */
export interface ColorEdits {
  /** Applies `call`, keeping its refusal sentence to show when it is refused. */
  change(call: TypedOperationCall): void;
  /**
   * Applies `model` through `map.setColorScale`; `note`, when given, says what the press removed
   * and shows once it applies.
   */
  changeScale(model: ColorScaleModel, note?: string): void;
  /** Applies these custom breaks, or keeps them with the refusal when they are refused. */
  commitBreaks(breaks: number[], editedIndex: number): void;
  /** The last refusal from {@link ColorEdits.change}, until the project changes. */
  refusal: string | undefined;
  /** Breaks the operation refused, until they apply or the project changes. */
  breakDraft: BreakDraft | undefined;
  /** The note an applied {@link ColorEdits.changeScale} left, until the project changes. */
  note: string | undefined;
}

/** The section's edits over the present project. */
export function useColorEdits(): ColorEdits {
  const { state, applyInDialog, commandDeps } = useEditor();
  const project = state.history.present;
  const refusal = useHeldUntilChange<string>();
  const draft = useHeldUntilChange<BreakDraft>();
  const noted = useHeldUntilChange<string>();

  const change = (call: TypedOperationCall) => {
    const outcome = applyInDialog(call);
    refusal.hold(outcome.ok ? undefined : outcome.message, project);
    return outcome.ok;
  };
  const changeScale = (model: ColorScaleModel, note?: string) => {
    const applied = change({ name: 'map.setColorScale', input: colorScaleInput(model) });
    // The note belongs to the project the press made, read now that it has applied.
    if (applied && note) noted.hold(note, commandDeps.getState().history.present);
  };
  const commitBreaks = (breaks: number[], editedIndex: number) => {
    const outcome = applyInDialog({
      name: 'map.setColorScale',
      input: colorScaleInput(withBreaks(breaks)),
    });
    draft.hold(outcome.ok ? undefined : { breaks, message: outcome.message, editedIndex }, project);
  };
  return {
    change,
    changeScale,
    commitBreaks,
    refusal: refusal.value,
    breakDraft: draft.value,
    note: noted.value,
  };
}
