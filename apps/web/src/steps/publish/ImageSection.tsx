/** Image controls for a separate, sized render of the current preview. */

import {
  IMAGE_FORMAT_LABELS,
  type ImageOptions,
  imageFileName,
  imageSize,
  largestScale,
  MAX_IMAGE_DIMENSION,
  SIZE_PRESETS,
  type SizePreset,
} from '@openstudio/core/export-options';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { type JSX, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ExportFailure } from '../../editor/commands/downloads';
import { canEncodeWebp, type ImageMeasurement } from '../../editor/commands/image-export';
import { splitNoticeMessage } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { SocialMode } from '../../editor/SocialToolbar';
import {
  effectiveImageOptions,
  selectActionVariant,
  selectImageSource,
} from '../../editor/state/selectors';
import {
  Button,
  Checkbox,
  Dialog,
  Field,
  Notice,
  NumberField,
  Section,
  type SectionProps,
  Segmented,
  Select,
} from '../../ui';
import { SocialImageControls } from './SocialImageControls';
import { useImageMeasurement } from './useImageMeasurement';

/** Explains a measured raster limit, including a figure that exceeds the limit at 1x. */
function scaleLimitText(maximum: number): string | undefined {
  if (maximum >= 3) return undefined;
  return maximum === 0
    ? 'Too large at 1x. Choose a smaller size.'
    : `Too large at ${maximum + 1}x. Choose ${maximum}x or smaller.`;
}

/** A preset's fixed pixels, shown beside its name in the Size list. */
function presetMeta(preset: SizePreset): string | undefined {
  if ('height' in preset) return `${preset.width} by ${preset.height} px`;
  return 'width' in preset ? `${preset.width} px` : undefined;
}

/**
 * The exported size under Export image. An SVG keeps fractional units in its file, so its label is
 * rounded to whole pixels. A raster drops the partial pixel, as its canvas does.
 */
function exportedSizeText({ width, height }: ImageMeasurement, options: ImageOptions): string {
  const pixels = (length: number) =>
    options.format === 'svg' ? Math.round(length) : Math.floor(length * options.scale);
  return `${pixels(width)} by ${pixels(height)} px`;
}

/** Show the verified SVG in an image, isolated from the editor's document and styles. */
function TableProof({ proof }: { proof: NonNullable<ImageMeasurement['table']> }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const src = URL.createObjectURL(new Blob([proof.svg], { type: 'image/svg+xml' }));
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [proof]);
  return (
    <figure className="grid min-w-0 gap-2">
      <figcaption className="type-label wrap-anywhere text-ink-2">{proof.scope}</figcaption>
      {url && (
        <>
          <div className="max-h-48 overflow-auto border border-line">
            <img className="mx-auto" src={url} alt="Table export preview" />
          </div>
          <Button variant="text" onPress={() => setOpen(true)}>
            Enlarge preview
          </Button>
          <Dialog title="Table image" wide isOpen={open} onOpenChange={setOpen}>
            <p className="wrap-anywhere">{proof.scope}</p>
            <img className="mx-auto max-w-none" src={url} alt="Table export preview" />
          </Dialog>
        </>
      )}
    </figure>
  );
}

/** The image section; settings belong to the editor session, rather than the chart. */
export function ImageSection({
  focusRequest,
  footer,
}: {
  focusRequest?: SectionProps['focusRequest'];
  footer: HTMLFieldSetElement | null;
}): JSX.Element {
  const { state } = useEditor();
  const errorTarget = useRef<HTMLDivElement>(null);
  const [revealError, setRevealError] = useState(false);
  const errorFocus = revealError
    ? { key: 'image-error', target: errorTarget, onHandled: () => setRevealError(false) }
    : undefined;
  return (
    <Section title="Image" focusRequest={errorFocus ?? focusRequest}>
      <SocialMode publish />
      {state.social.enabled ? (
        <SocialImageControls />
      ) : (
        <SingleImage
          footer={footer}
          errorTarget={errorTarget}
          revealError={() => setRevealError(true)}
        />
      )}
    </Section>
  );
}

function SingleImage({
  footer,
  errorTarget,
  revealError,
}: {
  footer: HTMLFieldSetElement | null;
  errorTarget: React.RefObject<HTMLDivElement | null>;
  revealError(): void;
}) {
  const size = useRef<HTMLButtonElement>(null);
  const {
    state,
    dispatch,
    isTable,
    primaryAction,
    navigate,
    previewSpec,
    hasData,
    stalePreparation,
    exportImage,
  } = useEditor();
  const stored = state.imageOptions;
  const [webp] = useState(canEncodeWebp);
  const options = useMemo(() => effectiveImageOptions(stored, isTable), [stored, isTable]);
  const name = imageFileName(state.history.present, options.format);
  const change = (patch: Partial<ImageOptions>) =>
    dispatch({ type: 'imageOptionsChanged', options: { ...options, ...patch } });
  const {
    measurement,
    finished,
    current,
    error: measurementError,
    clearError: clearMeasurementError,
  } = useImageMeasurement(
    selectImageSource(state, previewSpec),
    options,
    // A preset with its own width measures the same at any preview width.
    imageSize(options).width ?? state.previewWidth,
    exportDarkMode(darkModeOf(state.history.present)),
    hasData && state.renderError === null && stalePreparation === undefined,
  );
  const project = state.history.present;
  const [feedback, setFeedback] = useState<{
    project: typeof project;
    options: ImageOptions;
    previewWidth: number;
    failure?: ExportFailure;
  }>();
  const currentFeedback =
    feedback?.project === project &&
    feedback.options === options &&
    feedback.previewWidth === state.previewWidth
      ? feedback
      : undefined;
  const failure: ExportFailure | undefined = currentFeedback?.failure ?? measurementError;
  const message = failure ? splitNoticeMessage(failure.message) : undefined;
  async function run(exportOptions = options, previewWidth = state.previewWidth) {
    const failure = await exportImage(exportOptions, previewWidth);
    setFeedback({ project, options: exportOptions, previewWidth, failure });
    if (failure) revealError();
    else clearMeasurementError();
  }
  const vector = options.format === 'svg';
  const maximum = vector || !measurement ? 3 : largestScale(measurement.width, measurement.height);
  const blocked = state.exporting || !hasData || stalePreparation !== undefined;
  const disabled =
    blocked ||
    state.renderError !== null ||
    !finished ||
    measurementError?.tone === 'warning' ||
    (current && !vector && options.scale > maximum);
  const tooLarge = vector
    ? 'SVG is vector; scale applies to PNG and JPG.'
    : measurement
      ? scaleLimitText(maximum)
      : undefined;
  return (
    <>
      {!hasData ? (
        <div className="type-caption text-muted">
          Social sizes need data.{' '}
          <Button variant="text" onPress={() => navigate({ name: 'data' })}>
            Add data
          </Button>
        </div>
      ) : (
        isTable && (
          <div className="grid gap-1">
            <p className="type-caption text-muted">
              Tables grow with their rows. Social sizes need a fixed height.
            </p>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <Button variant="text" onPress={() => size.current?.focus()}>
                Set table width
              </Button>
              {state.access !== 'viewer' && (
                <Button
                  variant="text"
                  onPress={() => navigate({ name: 'visualize', tab: 'chart-type' })}
                >
                  Choose a chart type
                </Button>
              )}
            </div>
          </div>
        )
      )}
      <Field
        label="Format"
        help={
          isTable
            ? 'Tables export as PNG or SVG.'
            : webp
              ? undefined
              : 'This browser can’t save WebP. Use PNG, or open OpenStudio in Chrome, Edge or Firefox.'
        }
      >
        <Segmented
          label="Format"
          value={options.format}
          options={[
            { value: 'png', label: IMAGE_FORMAT_LABELS.png },
            { value: 'svg', label: IMAGE_FORMAT_LABELS.svg },
            { value: 'jpg', label: IMAGE_FORMAT_LABELS.jpg, isDisabled: isTable },
            { value: 'webp', label: IMAGE_FORMAT_LABELS.webp, isDisabled: isTable || !webp },
          ]}
          onChange={(format) =>
            change({ format, background: format === 'jpg' ? 'theme' : options.background })
          }
        />
      </Field>
      <Field
        label="Size"
        help={isTable ? "A table's height follows its rows. Choose a width." : undefined}
      >
        <Select
          label="Size"
          triggerRef={size}
          value={options.size.preset}
          options={[
            ...SIZE_PRESETS.map((preset) => ({
              value: preset.id,
              label: preset.label,
              meta: presetMeta(preset),
              isDisabled: isTable && 'height' in preset,
            })),
            { value: 'custom', label: 'Custom width' },
          ]}
          onChange={(preset) =>
            change({
              size: preset === 'custom' ? { preset, width: state.previewWidth } : { preset },
            })
          }
        />
      </Field>
      {options.size.preset === 'custom' && (
        <Field label="Width">
          <NumberField
            label="Width"
            value={options.size.width}
            minValue={1}
            maxValue={MAX_IMAGE_DIMENSION}
            step={1}
            isRequired
            unit="px"
            onChange={(width) => {
              if (width !== null) change({ size: { preset: 'custom', width } });
            }}
          />
        </Field>
      )}
      <Field label="Scale" help={failure?.message === tooLarge ? undefined : tooLarge}>
        <Segmented
          label="Scale"
          isDisabled={vector}
          value={String(options.scale)}
          options={([1, 2, 3] as const).map((scale) => ({
            value: String(scale),
            label: `${scale}x`,
            isDisabled: !vector && Boolean(measurement) && scale > maximum,
          }))}
          onChange={(value) => {
            const scale = Number(value);
            if (scale === 1 || scale === 2 || scale === 3) change({ scale });
          }}
        />
      </Field>
      <Field
        label="Background"
        help={options.format === 'jpg' ? 'JPG requires a theme background.' : undefined}
      >
        <Segmented
          label="Background"
          value={options.background}
          options={[
            { value: 'theme', label: 'Theme' },
            { value: 'transparent', label: 'Transparent', isDisabled: options.format === 'jpg' },
          ]}
          onChange={(background) => change({ background })}
        />
      </Field>
      <Checkbox
        label="Chart only, without title and footer"
        value={options.chartOnly}
        onChange={(chartOnly) => change({ chartOnly })}
      />
      {measurement?.table && <TableProof proof={measurement.table} />}
      {footer &&
        createPortal(
          <>
            <p className="type-caption grid min-w-0 text-muted">
              {state.renderError !== null ? (
                'Fix the chart in Visualize to export it.'
              ) : measurement ? (
                <>
                  <span className="type-data text-ink-2">
                    {exportedSizeText(measurement, options)}
                  </span>
                  {project.sequence && <span>Image uses the full base chart.</span>}
                  <span className="truncate" title={name}>
                    {name}
                  </span>
                </>
              ) : null}
            </p>
            <Button
              variant={selectActionVariant(primaryAction, 'export')}
              isDisabled={disabled}
              onPress={() => void run()}
            >
              {state.exporting ? 'Exporting…' : 'Export image'}
            </Button>
          </>,
          footer,
        )}
      {failure && message && (
        <div ref={errorTarget} tabIndex={-1} className="focus-visible:focus-ring-inset">
          <Notice
            tone={failure.tone}
            title={message.message}
            actions={
              failure.tone === 'danger' && (
                <Button
                  variant="secondary"
                  isDisabled={blocked || state.renderError !== null}
                  onPress={() => {
                    const retry = currentFeedback?.failure ? currentFeedback : undefined;
                    void run(retry?.options ?? options, retry?.previewWidth ?? state.previewWidth);
                  }}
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
    </>
  );
}
