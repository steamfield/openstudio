/**
 * How the Color section applies its edits and keeps what was not applied. Every control runs its
 * operation on the plain run path (`applyInDialog`), since no Color operation needs the map's
 * boundaries (`geographyNeededBy` names none of them). A refusal is kept beside the project it was
 * refused on, so it disappears with the next edit, an undo or an outside change. Custom breaks the
 * operation refused stay as typed until the author fixes them, which is the only Color state that
 * is not read from the spec.
 */
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { StudioProject } from '@openstudio/core/project';
import { useState } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { colorScaleInput, withBreaks } from './scale-choices';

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
  /** Applies `model` through `map.setColorScale`. */
  changeScale(model: ColorScaleModel): void;
  /** Applies these custom breaks, or keeps them with the refusal when they are refused. */
  commitBreaks(breaks: number[], editedIndex: number): void;
  /** The last refusal from {@link ColorEdits.change}, until the project changes. */
  refusal: string | undefined;
  /** Breaks the operation refused, until they apply or the project changes. */
  breakDraft: BreakDraft | undefined;
}

interface Held<T> {
  project: StudioProject;
  value: T;
}

/** The section's edits over the present project. */
export function useColorEdits(): ColorEdits {
  const { state, applyInDialog } = useEditor();
  const project = state.history.present;
  const [refusal, setRefusal] = useState<Held<string> | null>(null);
  const [draft, setDraft] = useState<Held<BreakDraft> | null>(null);
  if (refusal && refusal.project !== project) setRefusal(null);
  if (draft && draft.project !== project) setDraft(null);

  const change = (call: TypedOperationCall) => {
    const outcome = applyInDialog(call);
    setRefusal(outcome.ok ? null : { project, value: outcome.message });
  };
  const changeScale = (model: ColorScaleModel) =>
    change({ name: 'map.setColorScale', input: colorScaleInput(model) });
  const commitBreaks = (breaks: number[], editedIndex: number) => {
    const outcome = applyInDialog({
      name: 'map.setColorScale',
      input: colorScaleInput(withBreaks(breaks)),
    });
    setDraft(
      outcome.ok ? null : { project, value: { breaks, message: outcome.message, editedIndex } },
    );
  };
  return {
    change,
    changeScale,
    commitBreaks,
    refusal: refusal?.project === project ? refusal.value : undefined,
    breakDraft: draft?.project === project ? draft.value : undefined,
  };
}
