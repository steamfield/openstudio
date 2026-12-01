/** The text and chart annotation sections of the Annotate tab. */

import { chartOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { SectionMarkContext } from '../../../ui';
import { useChangeMark } from '../useChangeMark';
import { AnnotationsSection } from './AnnotationsSection';
import { TextSection } from './TextSection';
import { TooltipsSection } from './TooltipsSection';

/** The Annotate tab. @throws Never. */
export function AnnotateTab(): JSX.Element {
  const { spec } = useEditor();
  const chart = chartOf(spec);
  const { section, mark } = useChangeMark();
  return (
    <div>
      <SectionMarkContext.Provider value={section === 'text' ? mark : null}>
        <TextSection />
      </SectionMarkContext.Provider>
      {chart && (
        <>
          <SectionMarkContext.Provider value={section === 'annotations' ? mark : null}>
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
