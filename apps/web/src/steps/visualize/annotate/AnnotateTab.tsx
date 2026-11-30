/** The text and chart annotation sections of the Annotate tab. */

import { chartOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { AnnotationsSection } from './AnnotationsSection';
import { TextSection } from './TextSection';
import { TooltipsSection } from './TooltipsSection';

/** The Annotate tab. @throws Never. */
export function AnnotateTab(): JSX.Element {
  const { spec } = useEditor();
  const chart = chartOf(spec);
  return (
    <div>
      <TextSection />
      {chart && (
        <>
          <AnnotationsSection chart={chart} />
          <TooltipsSection chart={chart} />
        </>
      )}
    </div>
  );
}
