import { inspectPublication } from '@openstudio/core/embed-document';
import { altTextOf } from '@openstudio/core/operations/alt-text';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { StepFooter } from '../StepFooter';
import { ChecksSection } from './ChecksSection';
import { EmbedSection } from './EmbedSection';
import { FontNotice } from './FontNotice';
import { ImageSection } from './ImageSection';
import { PublishedData } from './PublishedData';

/** The Publish aside. */
export function PublishStep(): JSX.Element {
  const { state, dispatch, failedChecks, isChart, spec, navigate, stalePreparation } = useEditor();
  const project = state.history.present;
  const publication = useMemo(
    () => (stalePreparation ? undefined : inspectPublication(project)),
    [project, stalePreparation],
  );
  return (
    <div className="grid">
      <ChecksSection
        diagnostics={state.diagnostics}
        failedChecks={failedChecks}
        automaticAltText={isChart && altTextOf(spec) === ''}
        onOpenAnnotate={() => navigate({ name: 'visualize', tab: 'annotate' })}
        onPreview={(patch) => dispatch({ type: 'fixPreviewed', patch })}
      >
        <PublishedData publication={publication} />
      </ChecksSection>
      <FontNotice />
      <EmbedSection publication={publication} />
      <ImageSection />
      <StepFooter />
    </div>
  );
}
