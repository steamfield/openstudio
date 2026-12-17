import { altTextOf } from '@openstudio/core/operations/alt-text';
import { inspectPublication } from '@openstudio/core/publication';
import { type JSX, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, type SectionProps } from '../../ui';
import { StepFooter } from '../StepFooter';
import { ChecksSection } from './ChecksSection';
import { EmbedSection } from './EmbedSection';
import { FontNotice } from './FontNotice';
import { ImageSection } from './ImageSection';
import { PublishedData } from './PublishedData';
import { SocialDownload } from './SocialImageControls';

/** The Publish aside. */
export function PublishStep(): JSX.Element {
  const { state, dispatch, failedChecks, isChart, spec, navigate, stalePreparation } = useEditor();
  const dataRef = useRef<HTMLFieldSetElement>(null);
  const [destination, setDestination] = useState<'Image' | 'Embed'>();
  useEffect(() => {
    if (state.social.enabled) setDestination('Image');
  }, [state.social.enabled]);
  const focusRequest = useMemo<SectionProps['focusRequest']>(
    () =>
      destination && {
        key: destination,
        target: 'trigger',
        onHandled: () => setDestination(undefined),
      },
    [destination],
  );
  const project = state.history.present;
  const publication = useMemo(
    () => (stalePreparation ? undefined : inspectPublication(project)),
    [project, stalePreparation],
  );
  return (
    <div className="grid">
      <nav
        aria-label="Publish options"
        className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1"
      >
        {(['Image', 'Embed'] as const).map((title) => (
          <Button
            key={title}
            variant="ghost"
            aria-label={`Go to ${title}`}
            onPress={() => setDestination(title)}
          >
            {title}
          </Button>
        ))}
        <Button
          variant="ghost"
          aria-label="Go to Reader data"
          onPress={() => {
            dataRef.current?.scrollIntoView({ block: 'nearest' });
            dataRef.current?.focus();
          }}
        >
          Reader data
        </Button>
      </nav>
      <ChecksSection
        diagnostics={state.diagnostics}
        failedChecks={failedChecks}
        automaticAltText={isChart && altTextOf(spec) === ''}
        onOpenAnnotate={() => navigate({ name: 'visualize', tab: 'annotate' })}
        onPreview={(patch) => dispatch({ type: 'fixPreviewed', patch })}
      >
        <PublishedData publication={publication} dataRef={dataRef} />
      </ChecksSection>
      <FontNotice />
      <EmbedSection
        publication={publication}
        focusRequest={destination === 'Embed' ? focusRequest : undefined}
      />
      <ImageSection focusRequest={destination === 'Image' ? focusRequest : undefined} />
      <StepFooter>{state.social.enabled && <SocialDownload />}</StepFooter>
    </div>
  );
}
