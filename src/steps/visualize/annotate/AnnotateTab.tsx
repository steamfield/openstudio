import type { JSX } from 'react';
import { AnnotationControls } from '../../../ChartControls';
import { useEditor } from '../../../editor/EditorProvider';
import { ChromeFields } from '../../../Inspector';
import { chartOf } from '../../spec';

/**
 * Lane e. The Annotate tab, as the Annotate mock: {@link TextSection}, then
 * {@link AnnotationsSection} for charts only. Edits go to `change`.
 *
 * Interim: the legacy ChromeFields and AnnotationControls inside `data-legacy`.
 */

/** The Annotate tab. */
export function AnnotateTab(): JSX.Element {
  const { spec, change } = useEditor();
  const chart = chartOf(spec);
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        <ChromeFields spec={spec} onChange={change} />
        {chart && <AnnotationControls chart={chart} onChange={change} />}
      </div>
    </div>
  );
}
