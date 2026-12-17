/** The portable folder, local preview and paste-in embed code. */
import { EmbedRefusedError, embedDocument } from '@openstudio/core/embed-document';
import {
  DATA_LINK_ROW_HEIGHT,
  embedSlug,
  embedSnippets,
  PLAYBACK_HEIGHT,
} from '@openstudio/core/embed-folder';
import { ProjectFormatError } from '@openstudio/core/errors';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { type JSX, useEffect, useId, useMemo, useState } from 'react';
import type { ExportFailure } from '../../editor/commands/downloads';
import { measureImage } from '../../editor/commands/image-export';
import { splitNoticeMessage } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { readSiteAddress, writeSiteAddress } from '../../editor/state/browser-settings';
import { selectActionVariant } from '../../editor/state/selectors';
import { Button, CodeBlock, Field, Notice, Section, Segmented, TextField } from '../../ui';
import { GetTheData } from './GetTheData';

/** Uses the published spec, so neither preview-year nor image controls alter the embed. */
export function EmbedSection(): JSX.Element {
  const {
    state,
    hasData,
    stalePreparation,
    primaryAction,
    downloadEmbed,
    openTestEmbed,
    themeFonts,
  } = useEditor();
  const project = state.history.present;
  const darkMode = darkModeOf(project);
  const [siteAddress, setSiteAddress] = useState(readSiteAddress);
  const [code, setCode] = useState<'responsive' | 'iframe'>('responsive');
  const [working, setWorking] = useState<'download' | 'test' | null>(null);
  const [feedback, setFeedback] = useState<{
    project: typeof project;
    action: 'download' | 'test';
    failure?: ExportFailure;
  }>();
  const [measurement, setMeasurement] = useState<{
    chart: typeof chart;
    fonts: typeof themeFonts;
    height?: number;
    error?: string;
  }>();
  const refusalId = useId();
  const renderId = useId();
  const documentResult = useMemo(() => {
    try {
      return embedDocument(project, { runtime: '', width: state.width });
    } catch (error) {
      // A refusal the author can fix (an unpublished column, a map whose boundaries are not
      // attached) stands in for the embed code until they do.
      if (error instanceof EmbedRefusedError || error instanceof ProjectFormatError)
        return error.message;
      throw error;
    }
  }, [project, state.width]);
  const chart = typeof documentResult === 'string' ? null : documentResult;
  // The notice row already says why a stale chart cannot leave, so the section does not repeat it.
  const standingRefusal =
    typeof documentResult === 'string' && stalePreparation === undefined
      ? documentResult
      : undefined;
  const slug = embedSlug(project);
  useEffect(() => {
    if (code !== 'iframe' || !chart || !hasData || state.renderError !== null || !themeFonts)
      return;
    const controller = new AbortController();
    void measureImage(chart.spec, DEFAULT_IMAGE_OPTIONS, state.width, controller.signal, {
      darkMode: exportDarkMode(darkMode),
      fonts: themeFonts.fonts,
    }).then(
      (size) => {
        if (!controller.signal.aborted)
          setMeasurement({ chart, fonts: themeFonts, height: size.height });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(`Could not measure iframe for ${slug} at ${state.width}px.`, error);
        setMeasurement({
          chart,
          fonts: themeFonts,
          error: 'The iframe height could not be measured. Use Responsive, or try again.',
        });
      },
    );
    return () => controller.abort();
  }, [code, chart, hasData, state.renderError, state.width, slug, darkMode, themeFonts]);
  const height =
    measurement?.chart === chart &&
    measurement.fonts === themeFonts &&
    themeFonts !== null &&
    measurement.height !== undefined
      ? measurement.height +
        (chart?.sequence ? PLAYBACK_HEIGHT : 0) +
        (chart?.getTheData ? DATA_LINK_ROW_HEIGHT : 0)
      : undefined;
  const failure: ExportFailure | undefined = standingRefusal
    ? { tone: 'warning', message: standingRefusal }
    : feedback?.project === project
      ? feedback.failure
      : undefined;
  const refusal = failure?.message;
  const message = refusal ? splitNoticeMessage(refusal) : undefined;
  const testDescription = state.renderError !== null ? renderId : refusal ? refusalId : undefined;
  const measurementError =
    measurement?.chart === chart && measurement.fonts === themeFonts
      ? measurement.error
      : undefined;
  const snippetTitle = chart?.title;
  const snippets = useMemo(
    () =>
      snippetTitle === undefined
        ? null
        : embedSnippets(slug, snippetTitle, height ?? 0, siteAddress),
    [slug, snippetTitle, height, siteAddress],
  );
  const disabled =
    !hasData || state.renderError !== null || state.exporting || stalePreparation !== undefined;
  async function run(action: 'download' | 'test') {
    setWorking(action);
    setFeedback(undefined);
    try {
      const failure = await (action === 'download' ? downloadEmbed() : openTestEmbed());
      setFeedback({ project, action, failure });
    } finally {
      setWorking(null);
    }
  }
  return (
    <Section title="Embed">
      <p className="type-body text-ink-2">
        A folder to upload to your own site: the page, the chart’s data, the script, the fonts and a
        fallback image.
      </p>
      <div className="flex items-center gap-3">
        <Button
          variant={selectActionVariant(primaryAction, 'export')}
          isDisabled={disabled}
          aria-describedby={state.renderError !== null ? renderId : refusal ? refusalId : undefined}
          onPress={() => void run('download')}
        >
          {working === 'download' ? 'Making embed…' : 'Download embed'}
        </Button>
        <Button
          variant="text"
          isDisabled={disabled}
          aria-describedby={testDescription}
          onPress={() => void run('test')}
        >
          Test locally
        </Button>
      </div>
      {failure && message && (
        <div>
          <span id={refusalId} className="sr-only">
            {refusal}
          </span>
          <Notice
            tone={failure.tone}
            title={message.message}
            actions={
              failure.tone === 'danger' && (
                <Button
                  variant="secondary"
                  isDisabled={disabled}
                  onPress={() => void run(feedback?.action ?? 'download')}
                >
                  Try again
                </Button>
              )
            }
          >
            {message.body}
          </Notice>
        </div>
      )}
      {state.renderError !== null && (
        <p id={renderId} className="type-caption text-muted">
          Fix the chart in Visualize to export it.
        </p>
      )}
      <Field
        label="Site address"
        layout="stack"
        help="Where you upload the folder. The embed code uses it; left empty, the code keeps a placeholder to replace."
      >
        <TextField
          label="Site address"
          value={siteAddress}
          placeholder="https://YOUR-SITE"
          onChange={(address) => {
            setSiteAddress(address);
            writeSiteAddress(address);
          }}
        />
      </Field>
      <Field label="Code">
        <Segmented
          label="Code"
          value={code}
          options={[
            { value: 'responsive', label: 'Responsive' },
            { value: 'iframe', label: 'Iframe' },
          ]}
          onChange={setCode}
        />
      </Field>
      {refusal || stalePreparation ? null : snippets &&
        (code === 'responsive' || height !== undefined) ? (
        <CodeBlock title="Embed code" code={snippets[code]} language="xml" />
      ) : (
        !measurementError && <p className="type-caption text-muted">Measuring iframe height…</p>
      )}
      {code === 'iframe' && measurementError && (
        <p className="type-caption text-danger">{measurementError}</p>
      )}
      <p className="type-caption text-muted">
        {code === 'responsive'
          ? 'The chart sizes itself to the article.'
          : height === undefined
            ? 'An iframe keeps a fixed height. Use Responsive if your site allows scripts.'
            : `An iframe keeps its height of ${Math.ceil(height)} px. Use Responsive if your site allows scripts.`}
      </p>
      <GetTheData />
    </Section>
  );
}
