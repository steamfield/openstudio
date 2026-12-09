/**
 * A value a map section keeps only while the chart stays as it was when the value was set: a
 * refusal's sentence, or breaks the operation refused. It goes with the next edit, an Undo, a
 * Redo or an outside change, because each of those replaces the editor's present project.
 */
import type { StudioProject } from '@openstudio/core/project';
import { useCallback, useState } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';

/** What {@link useHeldUntilChange} returns. */
export interface HeldUntilChange<T> {
  /** The value held for the present project, or undefined. */
  value: T | undefined;
  /**
   * Holds `value` beside `project`, the project it belongs to: the present one when the value
   * came from a press that has just finished, read then rather than at render. Undefined clears.
   */
  hold(value: T | undefined, project: StudioProject): void;
}

interface Held<T> {
  project: StudioProject;
  value: T;
}

/** A value kept until the editor's present project is no longer the one it was held beside. */
export function useHeldUntilChange<T>(): HeldUntilChange<T> {
  const { state } = useEditor();
  const present = state.history.present;
  const [held, setHeld] = useState<Held<T> | null>(null);
  if (held && held.project !== present) setHeld(null);
  const hold = useCallback(
    (value: T | undefined, project: StudioProject) =>
      setHeld(value === undefined ? null : { project, value }),
    [],
  );
  return { value: held?.project === present ? held.value : undefined, hold };
}
