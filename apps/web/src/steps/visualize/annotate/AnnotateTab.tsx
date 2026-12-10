/** The text and chart annotation sections of the Annotate tab. */

import { formatRef } from '@openstudio/core/chart-ref';
import { chartOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { useClearPart } from '../../../editor/canvas/useCanvasParts';
import { useEditor } from '../../../editor/EditorProvider';
import { SectionMarkContext } from '../../../ui';
import { useChangeMark } from '../useChangeMark';
import { AnnotationsSection } from './AnnotationsSection';
import { TextSection } from './TextSection';
import { TooltipsSection } from './TooltipsSection';

/** The Annotate tab. @throws Never. */
export function AnnotateTab(): JSX.Element {
  const { spec, state, dispatch, route } = useEditor();
  const clearPart = useClearPart();
  const chart = chartOf(spec);
  const { section, mark } = useChangeMark();
  const selected = state.selectedPart;
  const focus = route.name === 'visualize' && route.tab === 'annotate' ? state.focusRequest : null;
  const selectionMark = selected
    ? {
        revealKey: formatRef(selected),
        clearLabel: 'Clear the selection',
        onClear: clearPart,
        focus: focus
          ? {
              ...focus,
              group: selected.kind === 'annotation' ? 'Selected note' : undefined,
              onHandled: () => dispatch({ type: 'focusRequestHandled', key: focus.key }),
            }
          : undefined,
      }
    : null;
  return (
    <div>
      <SectionMarkContext.Provider
        value={section === 'text' ? mark : selected?.kind === 'chrome' ? selectionMark : null}
      >
        <TextSection />
      </SectionMarkContext.Provider>
      {chart && (
        <>
          <SectionMarkContext.Provider
            value={
              section === 'annotations'
                ? mark
                : selected?.kind === 'annotation'
                  ? selectionMark
                  : null
            }
          >
            <AnnotationsSection chart={chart} />
          </SectionMarkContext.Provider>
          <SectionMarkContext.Provider value={section === 'tooltips' ? mark : null}>
            <TooltipsSection chart={chart} />
          </SectionMarkContext.Provider>
        </>
      )}
    </div>
  );
}
