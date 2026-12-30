/** The portable folder, local preview and paste-in embed code. */

import { EmbedRefusedError } from '@openstudio/core/embed-document';
import { embedHeight, embedSlug, embedSnippets } from '@openstudio/core/embed-folder';
import { imageTitle } from '@openstudio/core/export-options';
import type { Publication } from '@openstudio/core/publication';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { type JSX, useEffect, useId, useMemo, useState } from 'react';
import type { ExportFailure } from '../../editor/commands/downloads';
import { measureEmbed } from '../../editor/commands/image-export';
import { splitNoticeMessage } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { readSiteAddress, writeSiteAddress } from '../../editor/state/browser-settings';
import {
  Button,
  CodeBlock,
  Field,
  Notice,
  Section,
  type SectionProps,
  Segmented,
  TextField,
} from '../../ui';
import { GetTheData } from './GetTheData';

/** Uses the published spec, so neither preview-year nor image controls alter the embed. */
export function EmbedSection({
  publication,
  focusRequest,
}: {
  publication?: Publication;
  focusRequest?: SectionProps['focusRequest'];
}): JSX.Element {
  const {
    state,
    apply,
    hasData,
    stalePreparation,
    outputProblem,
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
    width: number;
    height?: number;
    error?: string;
  }>();
  const refusalId = useId();
  const renderId = useId();
  const embed = publication?.embed;
  const chart = embed instanceof Error ? null : (embed ?? null);
  const standingRefusal = embed instanceof Error ? embed.message : undefined;
  const slug = embedSlug(project);
  useEffect(() => {
    if (code !== 'iframe' || !chart || !hasData || state.renderError !== null || !themeFonts)
      return;
    const controller = new AbortController();
    void measureEmbed(chart.spec, state.width, controller.signal, {
      darkMode: exportDarkMode(darkMode),
      fonts: themeFonts.fonts,
    }).then(
      (size) => {
        if (!controller.signal.aborted)
          setMeasurement({ chart, fonts: themeFonts, width: state.width, height: size.height });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(`Could not measure iframe for ${slug} at ${state.width}px.`, error);
        setMeasurement({
          chart,
          fonts: themeFonts,
          width: state.width,
          error: 'The iframe height could not be measured. Use Responsive, or try again.',
        });
      },
    );
    return () => controller.abort();
  }, [code, chart, hasData, state.renderError, state.width, slug, darkMode, themeFonts]);
  const measured =
    measurement?.chart === chart &&
    measurement.fonts === themeFonts &&
    measurement.width === state.width &&
    themeFonts !== null &&
    state.renderError === null
      ? measurement
      : undefined;
  const height =
    chart && measured?.height !== undefined
      ? embedHeight(
          { sequence: chart.sequence, getTheData: !!publication?.shipped.getTheData },
          measured.height,
        )
      : undefined;
  const failure: ExportFailure | undefined = standingRefusal
    ? { tone: 'warning', message: standingRefusal }
    : feedback?.project === project
      ? feedback.failure
      : undefined;
  const refusal = failure?.message;
  const message = refusal ? splitNoticeMessage(refusal) : undefined;
  const testDescription = state.renderError !== null ? renderId : refusal ? refusalId : undefined;
  const measurementError = measured?.error;
  const snippetTitle = chart ? imageTitle(project) : undefined;
  const snippets = useMemo(
    () =>
      snippetTitle === undefined
        ? null
        : embedSnippets(slug, snippetTitle, height ?? 0, siteAddress),
    [slug, snippetTitle, height, siteAddress],
  );
  const disabled = state.exporting || outputProblem !== undefined;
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
    <Section title="Embed" defaultExpanded={false} focusRequest={focusRequest}>
      <p className="type-body text-ink-2">
        A folder to upload to your own site: the page, the chart’s data, the script, the fonts and a
        fallback image.
      </p>
      <div className="flex items-center gap-3">
        <Button
          variant="secondary"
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
          {embed instanceof EmbedRefusedError && (
            <Button
              onPress={() => apply({ name: 'published.setColumns', input: { columns: 'chart' } })}
            >
              Publish the columns the chart reads
            </Button>
          )}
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
      {publication && <GetTheData publication={publication} />}
    </Section>
  );
}
