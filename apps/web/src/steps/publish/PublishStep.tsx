import {
  isSymbolMap,
  pointsOnRegions,
  pointsShareMapRows,
} from '@openstudio/core/geography/predicates';
import { altTextOf } from '@openstudio/core/operations/alt-text';
import { inspectPublication, type Publication } from '@openstudio/core/publication';
import { mapOf } from '@openstudio/core/spec-kind';
import { type JSX, useEffect, useMemo, useState } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Notice, type SectionProps } from '../../ui';
import { ChecksSection } from './ChecksSection';
import { EmbedSection } from './EmbedSection';
import { FontNotice } from './FontNotice';
import { HostedSection } from './HostedSection';
import { ImageSection } from './ImageSection';
import { PlaceSection } from './PlaceSection';
import { SocialDownload } from './SocialImageControls';

function SymbolNames({ publication }: { publication: Publication }) {
  const { spec, apply, state } = useEditor();
  const map = mapOf(spec);
  const name = map?.points?.key?.field;
  const { shipped, embed } = publication;
  if (
    !map ||
    !name ||
    !isSymbolMap(map) ||
    pointsOnRegions(map) ||
    !pointsShareMapRows(map) ||
    embed instanceof Error ||
    !shipped.offerableColumns.includes(name) ||
    shipped.columns.includes(name)
  )
    return null;
  const columns = state.history.present.published?.columns;
  const included = Array.isArray(columns) ? columns : shipped.columns;
  return (
    <Notice
      tone="warning"
      title={`Readers won’t see the symbol names in the ${name} column.`}
      actions={
        <Button
          onPress={() =>
            apply({ name: 'published.setColumns', input: { columns: [...included, name] } })
          }
        >
          Include symbol names
        </Button>
      }
    >
      Including names publishes the whole column.
    </Notice>
  );
}

/** The Publish aside. */
export function PublishStep(): JSX.Element {
  const { state, dispatch, failedChecks, isChart, spec, navigate, stalePreparation } = useEditor();
  const [footer, setFooter] = useState<HTMLFieldSetElement | null>(null);
  const [destination, setDestination] = useState<'Image' | 'Embed' | 'Checks'>();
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
    <div className="flex h-full min-w-0 flex-col">
      {publication && <SymbolNames publication={publication} />}
      <div className="min-h-0 grow overflow-auto">
        <nav
          aria-label="Publish options"
          className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1"
        >
          {(['Image', 'Embed', 'Checks'] as const).map((title) => (
            <Button
              key={title}
              variant="ghost"
              aria-label={`Go to ${title}`}
              onPress={() => setDestination(title)}
            >
              {title}
            </Button>
          ))}
        </nav>
        <FontNotice />
        <HostedSection publication={publication} />
        <PlaceSection />
        <ImageSection
          footer={footer}
          focusRequest={destination === 'Image' ? focusRequest : undefined}
        />
        <EmbedSection
          publication={publication}
          focusRequest={destination === 'Embed' ? focusRequest : undefined}
        />
        <ChecksSection
          focusRequest={destination === 'Checks' ? focusRequest : undefined}
          diagnostics={state.diagnostics}
          failedChecks={failedChecks}
          automaticAltText={isChart && altTextOf(spec) === ''}
          onOpenAnnotate={() => navigate({ name: 'visualize', tab: 'annotate' })}
          onPreview={(patch) => dispatch({ type: 'fixPreviewed', patch })}
        />
      </div>
      <fieldset
        aria-label="Image export"
        ref={setFooter}
        className="flex shrink-0 items-center justify-between gap-3 border-t border-line p-3"
      >
        {state.social.enabled && <SocialDownload />}
      </fieldset>
    </div>
  );
}
