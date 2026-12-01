import { altTextOf } from '@openstudio/core/operations/alt-text';
import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { StepFooter } from '../StepFooter';
import { ChecksSection } from './ChecksSection';
import { EmbedSection } from './EmbedSection';
import { FontNotice } from './FontNotice';
import { ImageSection } from './ImageSection';

/** The Publish aside. */
export function PublishStep(): JSX.Element {
  const { state, dispatch, failedChecks, isChart, spec, navigate } = useEditor();
  return (
    <div className="grid">
      <ChecksSection
        diagnostics={state.diagnostics}
        failedChecks={failedChecks}
        automaticAltText={isChart && altTextOf(spec) === ''}
        onOpenAnnotate={() => navigate({ name: 'visualize', tab: 'annotate' })}
        onPreview={(patch) => dispatch({ type: 'fixPreviewed', patch })}
      />
      <FontNotice />
      <EmbedSection />
      <ImageSection />
      <StepFooter />
    </div>
  );
}
