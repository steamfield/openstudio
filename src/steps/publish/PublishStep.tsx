import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { StepFooter } from '../StepFooter';
import { ChecksSection } from './ChecksSection';
import { ExportSection } from './ExportSection';

/**
 * The Publish step's aside, as the Publish mock limited to Checks and Export:
 * {@link ChecksSection}, then {@link ExportSection}, then `<StepFooter/>`, which
 * shows Back only.
 */

/** The Publish aside. */
export function PublishStep(): JSX.Element {
  const { state, dispatch, failedChecks } = useEditor();
  return (
    <div className="grid">
      <ChecksSection
        diagnostics={state.diagnostics}
        failedChecks={failedChecks}
        onPreview={(patch) => dispatch({ type: 'fixPreviewed', patch })}
      />
      <ExportSection />
      <StepFooter />
    </div>
  );
}
