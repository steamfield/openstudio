/** The portable folder, local preview and paste-in embed code. */
import { EmbedRefusedError, embedDocument } from '@openstudio/core/embed-document';
import { embedFolder } from '@openstudio/core/embed-folder';
import { DEFAULT_IMAGE_OPTIONS, imageFileName } from '@openstudio/core/export-options';
import { type JSX, useEffect, useId, useMemo, useState } from 'react';
import { measureImage } from '../../editor/commands/image-export';
import { useEditor } from '../../editor/EditorProvider';
import { selectActionVariant } from '../../editor/state/selectors';
import { Button, CodeBlock, Field, Section, Segmented } from '../../ui';

/** Uses the published spec, so neither preview-year nor image controls alter the embed. */
export function EmbedSection(): JSX.Element {
  const { state, hasData, primaryAction, downloadEmbed, openTestEmbed, dispatch } = useEditor();
  const project = state.history.present;
  const [code, setCode] = useState<'responsive' | 'iframe'>('responsive');
  const [working, setWorking] = useState<'download' | 'test' | null>(null);
  const [feedback, setFeedback] = useState<{
    project: typeof project;
    download?: string;
    test?: string;
  }>();
  const [measurement, setMeasurement] = useState<{ chart: typeof chart; height: number }>();
  const refusalId = useId();
  const blockedId = useId();
  const renderId = useId();
  const chart = useMemo(() => {
    try {
      return embedDocument(project, { runtime: '', width: state.width });
    } catch (error) {
      if (error instanceof EmbedRefusedError) return null;
      throw error;
    }
  }, [project, state.width]);
  useEffect(() => {
    if (code !== 'iframe' || !chart || !hasData || state.renderError !== null) return;
    const controller = new AbortController();
    void measureImage(chart.spec, DEFAULT_IMAGE_OPTIONS, state.width, controller.signal).then(
      (size) => {
        if (!controller.signal.aborted) setMeasurement({ chart, height: size.height });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Embed measurement failed: fallback.png.', error);
        dispatch({
          type: 'exportFailed',
          message: 'The embed could not be made. Reload the page and try again.',
        });
      },
    );
    return () => controller.abort();
  }, [code, chart, hasData, state.renderError, state.width, dispatch]);
  const height = measurement?.chart === chart ? measurement?.height : undefined;
  const refusal = feedback?.project === project ? feedback.download : undefined;
  const blocked = feedback?.project === project ? feedback.test : undefined;
  const snippets =
    chart &&
    embedFolder({
      slug: imageFileName(project, ''),
      document: chart,
      runtimeFiles: [],
      loader: new Uint8Array(),
      fonts: [],
      fallback: { bytes: new Uint8Array(), width: state.width, height: height ?? 0 },
      csv: '',
    }).snippets;
  const disabled = !hasData || state.renderError !== null || state.exporting || working !== null;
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
          aria-describedby={state.renderError !== null ? renderId : blocked ? blockedId : undefined}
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
      {blocked && (
        <p id={blockedId} className="type-caption text-danger">
          {blocked}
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
      <CodeBlock
        title="Embed code"
        code={snippets && (code === 'responsive' || height !== undefined) ? snippets[code] : ''}
      />
      <p className="type-caption text-muted">The chart sizes itself to the article.</p>
    </Section>
  );
}
