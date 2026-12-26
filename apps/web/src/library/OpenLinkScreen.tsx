/** The `#/open` screen: shows the chart a link carries and creates it when the person asks. */

import { CHART_TYPE_LABELS } from '@openstudio/core/chart-type';
import { altTextOf } from '@openstudio/core/operations/alt-text';
import type { StudioProject } from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { chartTitle } from '@openstudio/library/chart-record';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import { type JSX, useEffect, useMemo, useState } from 'react';
import { useOpeningStep } from '../app/Opening';
import { StudioActivity } from '../shared/Brand';
import { ChartThumbnail } from '../shared/ChartThumbnail';
import { svgDataUrl } from '../shared/svg-data-url';
import { Button, Notice } from '../ui';
import { LibraryTopBar } from './LibraryTopBar';
import { LinkCopy } from './LinkCopy';
import { isLinkRefusal, linkedChartRoute, openLink } from './open-link';
import { SavedWhere } from './SavedWhere';
import { StorageUnavailableNotice } from './StorageUnavailableNotice';
import { useStartChart } from './use-start-chart';

const COUNT = new Intl.NumberFormat('en-US');
const CHART_PREVIEW_SIZE = { width: 720, height: 450 };
const LIBRARY_HREF = '#/';

type LinkState =
  | { status: 'opening' }
  | { status: 'ready'; project: StudioProject }
  | { status: 'failed'; message: string };

/** The sentence a failed link shows. Logs anything that is not a refusal. */
function linkFailure(cause: unknown): string {
  if (isLinkRefusal(cause)) return cause.message;
  console.error('Could not open the chart link.', cause);
  return 'Something went wrong while opening this link.';
}

/** Reads the link once per `parameters`, and drops a result that lands after the screen is gone. */
function useLinkedChart(parameters: string): LinkState {
  const [state, setState] = useState<LinkState>({ status: 'opening' });
  useEffect(() => {
    let current = true;
    setState({ status: 'opening' });
    openLink(parameters).then(
      (project) => {
        if (current) setState({ status: 'ready', project });
      },
      (cause: unknown) => {
        if (current) setState({ status: 'failed', message: linkFailure(cause) });
      },
    );
    return () => {
      current = false;
    };
  }, [parameters]);
  return state;
}

/** The chart's source line without the "Source:" an author may have typed, or '' when it has none. */
function sourceCredit(spec: SupportedSpec): string {
  const source = spec.chrome?.source;
  const text = typeof source === 'string' ? source : source?.text;
  return (text ?? '').replace(/^\s*source:/i, '').trim();
}

/** A still picture of the chart, or its type's drawing when there is none, as for every map. */
function LinkPreview({ project }: { project: StudioProject }) {
  const { spec, chartType } = project;
  const svg = useMemo(
    // A size turns table previews off, so only a chart asks for one.
    () => thumbnailFor(spec, 'type' in spec ? undefined : CHART_PREVIEW_SIZE),
    [spec],
  );
  return (
    <div className="grid aspect-8/5 min-w-0 place-items-center border border-line bg-canvas p-4 lg:flex-1">
      {svg ? (
        <img
          src={svgDataUrl(svg)}
          alt={altTextOf(spec) || `Preview: ${CHART_TYPE_LABELS[chartType]}`}
          className="block h-full min-h-0 w-full min-w-0 object-contain"
        />
      ) : (
        <div className="w-1/2 text-muted">
          <ChartThumbnail kind={chartType === 'custom' ? 'arc' : chartType} colored />
        </div>
      )}
    </div>
  );
}

/** What the person should know about the chart before making a copy of it. */
function LinkFacts({ project }: { project: StudioProject }) {
  const rows = project.spec.data.length;
  const credit = sourceCredit(project.spec);
  return (
    <>
      <div className="grid gap-1">
        <p className="type-body text-ink">
          {COUNT.format(rows)} {rows === 1 ? 'row' : 'rows'}
        </p>
        {credit && <p className="type-caption text-muted wrap-anywhere">Source: {credit}</p>}
      </div>
      {project.chartType === 'custom' && (
        <p className="type-body text-ink-2">
          Studio can add notes and change the size of this kind of chart, but has no settings for
          its marks.
        </p>
      )}
    </>
  );
}

/** The linked chart with the button that makes the person's own copy. */
function LinkedChart({ project }: { project: StudioProject }) {
  const { unavailableReason, start, pending, failure } = useStartChart();
  const edit = () =>
    void start(() => project, {
      firstSuggestion: false,
      open: linkedChartRoute(project),
      replace: true,
    });
  return (
    <>
      <h1 className="type-headline text-ink wrap-anywhere">{chartTitle(project.spec)}</h1>
      {unavailableReason && <StorageUnavailableNotice reason={unavailableReason} />}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        <LinkPreview project={project} />
        <div className="grid min-w-0 gap-4 lg:w-inspector">
          <LinkFacts project={project} />
          <p className="type-body text-ink-2 lg:hidden">
            The editor scrolls sideways in windows narrower than 1024 pixels. Copy this link to open
            it on a computer.
          </p>
          {failure && (
            <Notice tone="danger" title="Could not create the chart">
              {failure}
            </Notice>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" isDisabled={pending} onPress={edit}>
              Edit chart
            </Button>
            <LinkCopy />
            <Button href={LIBRARY_HREF}>Go to library</Button>
          </div>
          <SavedWhere />
        </div>
      </div>
    </>
  );
}

/** Why the link opened no chart, and the way on from it. */
function LinkFailure({ message }: { message: string }) {
  return (
    <>
      <h1 className="type-headline text-ink">Chart from a link</h1>
      <Notice
        tone="danger"
        title="Could not open this link"
        actions={<Button href={LIBRARY_HREF}>Go to library</Button>}
      >
        {message}
      </Notice>
    </>
  );
}

/** Props for {@link OpenLinkScreen}. */
export interface OpenLinkScreenProps {
  /** Everything after `#/open?`, undecoded. */
  parameters: string;
}

/** Shows a linked chart, or why it could not be opened. Opening a link never saves anything. */
export function OpenLinkScreen({ parameters }: OpenLinkScreenProps): JSX.Element {
  const link = useLinkedChart(parameters);
  const opening = link.status === 'opening';
  // On a direct visit the page's own opening mark stays up until the chart is ready.
  const underOpeningFrame = useOpeningStep(opening);
  return (
    <>
      <LibraryTopBar>{null}</LibraryTopBar>
      <main className="mx-auto grid w-full min-w-0 max-w-276 gap-6 px-4 py-10 sm:px-8">
        {opening && !underOpeningFrame && <StudioActivity label="Opening the chart" />}
        {link.status === 'ready' && <LinkedChart project={link.project} />}
        {link.status === 'failed' && <LinkFailure message={link.message} />}
      </main>
    </>
  );
}
