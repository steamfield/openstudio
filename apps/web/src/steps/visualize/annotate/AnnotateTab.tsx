/** The text and chart annotation sections of the Annotate tab. */

import { chartOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { SectionMarkContext } from '../../../ui';
import { AnnotationsSection } from './AnnotationsSection';
import { TextSection } from './TextSection';
import { TooltipsSection } from './TooltipsSection';

/** The Annotate tab. @throws Never. */
export function AnnotateTab(): JSX.Element {
  const { spec, state, dispatch } = useEditor();
  const chart = chartOf(spec);
  const change = state.markedChange;
  const area = change?.operation.split('.')[0];
  const mark = change
    ? {
        clearLabel: 'Clear the mark',
        onClear: () => dispatch({ type: 'changeMarked', change: null }),
        revealKey: change.key,
      }
    : null;
  return (
    <div>
      <TextSection />
      {chart && (
        <>
          <SectionMarkContext.Provider value={area === 'annotation' ? mark : null}>
            <AnnotationsSection chart={chart} />
          </SectionMarkContext.Provider>
          <SectionMarkContext.Provider value={area === 'tooltip' ? mark : null}>
            <TooltipsSection chart={chart} />
          </SectionMarkContext.Provider>
        </>
      )}
    </div>
  );
}
