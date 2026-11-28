import type { JSX } from 'react';
import { chartOf } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { AnnotationsSection } from './AnnotationsSection';
import { TextSection } from './TextSection';

/**
 * The Annotate tab, as the Annotate mock: {@link TextSection}, then
 * {@link AnnotationsSection} for charts only. Edits go to the editor's `change`.
 */

/** The Annotate tab. */
export function AnnotateTab(): JSX.Element {
  const { spec, change } = useEditor();
  const chart = chartOf(spec);
  return (
    <div>
      <TextSection spec={spec} onChange={change} />
      {chart && <AnnotationsSection chart={chart} onChange={change} />}
    </div>
  );
}
