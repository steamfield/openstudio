/** Resolves the current assistant change to its inspector section and reveal mark. */

import { type ChangeSection, changeSection } from '../../editor/change-section';
import { useEditor } from '../../editor/EditorProvider';
import type { SectionMark } from '../../ui';

/**
 * Returns the declared destination, the targeted `ChartRef` string and the clearable mark for this
 * change press, or, without a press, the flash for a change the assistant just made, which clears
 * itself once played.
 * @throws {Error} When used outside an editor.
 */
export function useChangeMark(): {
  section: ChangeSection | undefined;
  ref: string | undefined;
  mark: SectionMark | null;
} {
  const { spec, state, dispatch } = useEditor();
  const change = state.markedChange;
  const reveal = state.changeReveal;
  if (!change && reveal)
    return {
      section: changeSection(reveal.operation, spec)?.section,
      ref: reveal.ref,
      mark: {
        revealKey: reveal.key,
        flash: true,
        onFlashEnd: () => dispatch({ type: 'changeRevealEnded', key: reveal.key }),
      },
    };
  return {
    section: change ? changeSection(change.operation, spec)?.section : undefined,
    ref: change?.ref,
    mark: change
      ? {
          clearLabel: 'Clear the mark',
          onClear: () => dispatch({ type: 'changeMarked', change: null }),
          revealKey: change.key,
        }
      : null,
  };
}
