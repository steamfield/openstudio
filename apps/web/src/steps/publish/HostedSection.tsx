/**
 * The Publish card on an accounts server: whether the chart is public, what leaves with it,
 * Publish or Republish with their progress and failures, Unpublish, and the live links. A
 * signed-out demo visitor sees the account card in its place.
 */
import type { Publication } from '@openstudio/core/publication';
import { publishedSentence } from '@openstudio/core/shipped-data';
import type { PublishStatus } from '@openstudio/library/publishing';
import { type JSX, useEffect, useState } from 'react';
import { useChartStore } from '../../app/StoreProvider';
import { publishingMessage } from '../../editor/commands/publish';
import { useEditor } from '../../editor/EditorProvider';
import { selectActionVariant } from '../../editor/state/selectors';
import type { PublishActivity, Publishing } from '../../editor/usePublishing';
import { demoEnabled } from '../../store/demo-mode';
import {
  Button,
  Checkbox,
  Loading,
  Notice,
  Section,
  type SectionProps,
  useLoadingTransition,
  Working,
} from '../../ui';
import { DemoAccessCard } from './DemoAccessCard';
import { HostedLinks, PublishedTime } from './HostedLinks';
import { UnpublishDialog } from './UnpublishDialog';

const OFF_SENTENCE = 'An admin has turned off publishing on this server.';
const DEMO_NOINDEX = 'Charts published on this demo are always hidden from search engines.';
const VIEWER_SENTENCE =
  'This chart is open for editing in another tab, so only that tab can publish it.';

/** The sentence under the card's head: what readers see now, or what publishing will do. */
function standing(publication: PublishStatus, changed: boolean): string {
  if (!publication.published)
    return 'Publishing puts the chart at a public link with embed code. Anyone with the link can see it and its data. Readers see nothing until then.';
  if (changed)
    return `Readers see version ${publication.version} until you publish again. The link and the embed code stay the same.`;
  return `Published. Readers see version ${publication.version} at this link, and the embed code below shows it in an article.`;
}

/** The result of the last press, as a notice or a status line. */
function ActivityLine({
  activity,
  published,
  onRetry,
}: {
  activity: PublishActivity;
  published: boolean;
  onRetry?: () => void;
}): JSX.Element | null {
  if (activity.status === 'working')
    return (
      <Working
        label={
          activity.action === 'publish'
            ? 'Uploading the chart, its data and fonts'
            : 'Taking the chart down'
        }
      />
    );
  if (activity.status === 'succeeded')
    return (
      <output className="type-body text-ink-2">
        {activity.action === 'publish'
          ? `Published version ${activity.version}.`
          : 'Unpublished. Pages that embed the chart now say it is no longer available.'}
      </output>
    );
  if (activity.status === 'changed') return <Notice title={activity.message} />;
  if (activity.status !== 'failed') return null;
  const title =
    activity.action === 'unpublish'
      ? 'Still published.'
      : published
        ? 'Not published. The previous version is still live.'
        : 'Not published.';
  return (
    <Notice
      tone="danger"
      title={title}
      actions={onRetry && <Button onPress={onRetry}>Try again</Button>}
    >
      {activity.message}
    </Notice>
  );
}

/** The card's body once the server has answered. */
function HostedCard({
  publication,
  shipped,
  publishing,
}: {
  publication: PublishStatus;
  shipped?: Publication;
  publishing: Publishing;
}): JSX.Element {
  const { primaryAction, state, outputProblem } = useEditor();
  const { activity, badge, canAct } = publishing;
  // The demo server hides every page from search engines whatever the request says.
  const demo = demoEnabled();
  const [chosenNoindex, setNoindex] = useState(publication.noindex);
  const noindex = demo || chosenNoindex;
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setNoindex(publication.noindex), [publication.noindex]);
  const sentence =
    shipped && !(shipped.embed instanceof Error) && publishedSentence(shipped.shipped);
  const blocked = !publication.enabled
    ? OFF_SENTENCE
    : state.access !== 'owner'
      ? VIEWER_SENTENCE
      : outputProblem;
  const canPublish = canAct && !blocked;
  const retry = () =>
    activity.status === 'failed' && activity.action === 'unpublish'
      ? void publishing.unpublish()
      : void publishing.publish(noindex);
  return (
    <>
      <p className="type-body text-ink-2">{standing(publication, badge !== null)}</p>
      {publication.published && publication.publishedAt !== null && (
        <p className="type-caption text-muted">
          Version {publication.version}, published <PublishedTime at={publication.publishedAt} />
          {publication.publisher && ` by ${publication.publisher}`}
        </p>
      )}
      {sentence && (
        <p className="type-caption wrap-anywhere text-muted">
          {sentence.lead} {sentence.text}
        </p>
      )}
      <Checkbox
        label="Hide from search engines"
        description={
          demo
            ? DEMO_NOINDEX
            : 'Asks search engines not to list the public page. Applies when you publish.'
        }
        value={noindex}
        isDisabled={demo || !canPublish}
        onChange={setNoindex}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant={selectActionVariant(primaryAction, 'publish')}
          isDisabled={!canPublish}
          onPress={() => void publishing.publish(noindex)}
        >
          {publication.published ? 'Republish' : 'Publish chart'}
        </Button>
        {publication.published && publication.canUnpublish && (
          <Button isDisabled={!canAct} onPress={() => setConfirming(true)}>
            Unpublish
          </Button>
        )}
      </div>
      {blocked && <p className="type-caption text-muted">{blocked}</p>}
      <ActivityLine
        activity={activity}
        published={publication.published}
        onRetry={
          canPublish || (activity.status === 'failed' && activity.action === 'unpublish')
            ? retry
            : undefined
        }
      />
      {publication.published && publication.url !== null && (
        <HostedLinks publication={{ ...publication, url: publication.url }} />
      )}
      <UnpublishDialog
        isOpen={confirming}
        version={publication.version}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void publishing.unpublish();
        }}
      />
    </>
  );
}

/**
 * The Publish card, shown only on an accounts server. With publishing turned off it stays
 * hidden unless the chart is already live, so its links and Unpublish remain reachable.
 */
export function HostedSection({
  publication: shipped,
  focusRequest,
}: {
  publication?: Publication;
  focusRequest?: SectionProps['focusRequest'];
}): JSX.Element | null {
  const { publishing } = useEditor();
  const { location } = useChartStore();
  const { state } = publishing;
  const loading = useLoadingTransition(state.status === 'loading');
  if (state.status === 'unavailable')
    return demoEnabled() && location.kind !== 'server' ? (
      <DemoAccessCard focusRequest={focusRequest} />
    ) : null;
  if (
    !loading.visible &&
    state.status === 'ready' &&
    !state.publication.enabled &&
    !state.publication.published
  )
    return null;
  const meta =
    loading.visible || state.status !== 'ready'
      ? undefined
      : state.publication.published
        ? `Version ${state.publication.version}`
        : 'Not published';
  return (
    <Section title="Publish" meta={meta} focusRequest={focusRequest}>
      {loading.visible && (
        <Loading transition={loading.props} label="Checking whether the chart is published" />
      )}
      {!loading.visible && state.status === 'failed' && (
        <Notice
          tone="danger"
          title="Could not check whether the chart is published."
          actions={<Button onPress={publishing.reload}>Try again</Button>}
        >
          {publishingMessage(state.error)}
        </Notice>
      )}
      {!loading.visible && state.status === 'ready' && (
        <HostedCard publication={state.publication} shipped={shipped} publishing={publishing} />
      )}
    </Section>
  );
}
