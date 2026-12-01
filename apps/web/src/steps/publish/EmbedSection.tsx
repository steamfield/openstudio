/** The portable folder, local preview and paste-in embed code. */
import { EmbedRefusedError, embedDocument } from '@openstudio/core/embed-document';
import { embedSnippets } from '@openstudio/core/embed-folder';
import { DEFAULT_IMAGE_OPTIONS, embedSlug } from '@openstudio/core/export-options';
import { type JSX, useEffect, useId, useMemo, useState } from 'react';
import { measureImage } from '../../editor/commands/image-export';
import { useEditor } from '../../editor/EditorProvider';
import { selectActionVariant } from '../../editor/state/selectors';
import { Button, CodeBlock, Field, Section, Segmented } from '../../ui';
import { GetTheData } from './GetTheData';

/** Uses the published spec, so neither preview-year nor image controls alter the embed. */
export function EmbedSection(): JSX.Element {
  const { state, hasData, primaryAction, downloadEmbed, openTestEmbed } = useEditor();
  const project = state.history.present;
  const [code, setCode] = useState<'responsive' | 'iframe'>('responsive');
  const [working, setWorking] = useState<'download' | 'test' | null>(null);
  const [feedback, setFeedback] = useState<{
    project: typeof project;
    download?: string;
    test?: string;
  }>();
  const [measurement, setMeasurement] = useState<{
    chart: typeof chart;
    height?: number;
    error?: string;
  }>();
  const refusalId = useId();
  const testMessageId = useId();
  const renderId = useId();
  const documentResult = useMemo(() => {
    try {
      return embedDocument(project, { runtime: '', width: state.width });
    } catch (error) {
      if (error instanceof EmbedRefusedError) return error.message;
      throw error;
    }
  }, [project, state.width]);
  const chart = typeof documentResult === 'string' ? null : documentResult;
  const standingRefusal = typeof documentResult === 'string' ? documentResult : undefined;
  const slug = embedSlug(project);
  useEffect(() => {
    if (code !== 'iframe' || !chart || !hasData || state.renderError !== null) return;
    const controller = new AbortController();
    void measureImage(chart.spec, DEFAULT_IMAGE_OPTIONS, state.width, controller.signal).then(
      (size) => {
        if (!controller.signal.aborted) setMeasurement({ chart, height: size.height });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(`Could not measure iframe for ${slug} at ${state.width}px.`, error);
        setMeasurement({
          chart,
          error: 'The iframe height could not be measured. Use Responsive, or try again.',
        });
      },
    );
    return () => controller.abort();
  }, [code, chart, hasData, state.renderError, state.width, slug]);
  const height = measurement?.chart === chart ? measurement?.height : undefined;
  const refusal =
    standingRefusal ?? (feedback?.project === project ? feedback.download : undefined);
  const testMessage = feedback?.project === project ? feedback.test : undefined;
  const measurementError = measurement?.chart === chart ? measurement.error : undefined;
  const snippetTitle = chart?.title;
  const snippets = useMemo(
    () => (snippetTitle === undefined ? null : embedSnippets(slug, snippetTitle, height ?? 0)),
    [slug, snippetTitle, height],
  );
  const disabled = !hasData || state.renderError !== null || state.exporting;
  async function run(action: 'download' | 'test') {
    setWorking(action);
    setFeedback(undefined);
    try {
      const message = await (action === 'download' ? downloadEmbed() : openTestEmbed());
      setFeedback({ project, [action]: message });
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
          aria-describedby={
            state.renderError !== null ? renderId : testMessage ? testMessageId : undefined
          }
          onPress={() => void run('test')}
        >
          Test locally
        </Button>
      </div>
      {refusal && (
        <p id={refusalId} className="type-caption text-danger">
          {refusal}
        </p>
      )}
      {testMessage && (
        <p id={testMessageId} className="type-caption text-danger">
          {testMessage}
        </p>
      )}
      {state.renderError !== null && (
        <p id={renderId} className="type-caption text-muted">
          Fix the chart in Visualize to export it.
        </p>
      )}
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
      {refusal ? (
        <p className="type-body text-danger">{refusal}</p>
      ) : snippets && (code === 'responsive' || height !== undefined) ? (
        <CodeBlock title="Embed code" code={snippets[code]} />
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
