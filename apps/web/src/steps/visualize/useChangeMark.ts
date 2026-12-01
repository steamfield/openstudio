/** Resolves the current assistant change to its inspector section and reveal mark. */
import { useEditor } from '../../editor/EditorProvider';
import type { SectionMark } from '../../ui';
import { type ChangeSection, changeSection } from './change-section';

/**
 * Returns the declared destination and the clearable mark for this change press.
 * @throws {Error} When used outside an editor.
 */
export function useChangeMark(): { section: ChangeSection | undefined; mark: SectionMark | null } {
  const { spec, state, dispatch } = useEditor();
  const change = state.markedChange;
  return {
    section: change ? changeSection(change.operation, spec)?.section : undefined,
    mark: change
      ? {
          clearLabel: 'Clear the mark',
          onClear: () => dispatch({ type: 'changeMarked', change: null }),
          revealKey: change.key,
        }
      : null,
  };
}
