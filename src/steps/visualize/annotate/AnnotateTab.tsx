/** The text and chart annotation sections of the Annotate tab. */
import type { JSX } from 'react';
import { withEditableAnnotationIds } from '../../../core/edit';
import { chartOf } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { AnnotationsSection } from './AnnotationsSection';
import { TextSection } from './TextSection';

/** The Annotate tab. */
export function AnnotateTab(): JSX.Element {
  const { spec } = useEditor();
  const chart = chartOf(spec);
  return (
    <div>
      <TextSection />
      {chart && <AnnotationsSection chart={withEditableAnnotationIds(chart)} />}
    </div>
  );
}
